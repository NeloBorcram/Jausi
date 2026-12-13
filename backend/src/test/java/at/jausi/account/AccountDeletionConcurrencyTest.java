package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * US-26 under concurrency: deleting the same account at the same time never ends in a server error.
 */
@ApiTest
class AccountDeletionConcurrencyTest {
    /** At most five: more password checks in flight answer 429 (deletion limit of the contract). */
    private static final int REQUESTS = 5;

    @LocalServerPort int port;
    @Autowired AccountRepository accounts;
    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;

    @Test
    void concurrentDeletionsOfTheSameSessionAnswer204Or401() throws Exception {
        TestAccount account = TestAccount.register(port);
        account.client().csrfToken();
        // Copies share the session, like repeated clicks in one browser.
        List<ApiClient> clicks = new ArrayList<>();
        for (int i = 0; i < REQUESTS; i++) {
            clicks.add(account.client().copy());
        }

        List<ApiResponse> responses = new ArrayList<>();
        ExecutorService pool = Executors.newFixedThreadPool(REQUESTS);
        // A row lock held by the test lets every request read the account, but none delete it yet.
        try (Connection lock = dataSource.getConnection()) {
            lock.setAutoCommit(false);
            try (PreparedStatement select =
                    lock.prepareStatement("select id from account where email = ? for update")) {
                select.setString(1, account.email());
                select.executeQuery();
            }
            CountDownLatch start = new CountDownLatch(1);
            List<Future<ApiResponse>> results = new ArrayList<>();
            for (ApiClient click : clicks) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return click.delete(
                                    "/api/account", Map.of("password", account.password()));
                        }));
            }
            start.countDown();
            awaitBlockedRequests();
            lock.commit();
            for (Future<ApiResponse> result : results) {
                responses.add(result.get(30, TimeUnit.SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(responses)
                .extracting(ApiResponse::status)
                .as(responses.toString())
                .allSatisfy(status -> assertThat(status).isIn(204, 401))
                .contains(204);
        assertThat(accounts.findByEmail(account.email())).isEmpty();
        assertThat(account.client().get("/api/session").status()).isEqualTo(401);
    }

    /**
     * Waits until all requests wait for a database lock. Gives up after a few seconds without
     * failing: an implementation may let the requests wait elsewhere.
     */
    private void awaitBlockedRequests() throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
        while (System.nanoTime() < deadline
                && jdbc.queryForObject(
                                "select count(*) from pg_stat_activity where datname = current_database() "
                                        + "and wait_event_type = 'Lock'",
                                Integer.class)
                        < REQUESTS) {
            Thread.sleep(20);
        }
    }
}
