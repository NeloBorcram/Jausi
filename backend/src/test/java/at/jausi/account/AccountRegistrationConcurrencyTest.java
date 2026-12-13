package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * US-23 AK 3 under concurrency: the same e-mail registered at the same time gives one 201,
 * otherwise 409.
 */
@ApiTest
class AccountRegistrationConcurrencyTest {
    private static final int REQUESTS = 10;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void concurrentRegistrationsOfTheSameEmailCreateOneAccountAndAnswerConflictOtherwise()
            throws Exception {
        String email = TestAccount.uniqueEmail();
        List<ApiClient> browsers = new ArrayList<>();
        for (int i = 0; i < REQUESTS; i++) {
            ApiClient browser = new ApiClient(port);
            browser.csrfToken();
            browsers.add(browser);
        }
        List<ApiResponse> responses = new ArrayList<>();
        ExecutorService pool = Executors.newFixedThreadPool(REQUESTS);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<ApiResponse>> results = new ArrayList<>();
            for (ApiClient browser : browsers) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return browser.post(
                                    "/api/account",
                                    credentials(email, TestAccount.DEFAULT_PASSWORD));
                        }));
            }
            start.countDown();
            for (Future<ApiResponse> result : results) {
                responses.add(result.get(30, TimeUnit.SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(responses)
                .as(responses.toString())
                .allSatisfy(response -> assertThat(response.status()).isIn(201, 409));
        assertThat(responses).filteredOn(response -> response.status() == 201).hasSize(1);
        assertThat(responses)
                .filteredOn(response -> response.status() == 409)
                .allSatisfy(response -> assertThat(response.errorCode()).isEqualTo("CONFLICT"));
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account where email = ?",
                                Integer.class,
                                email))
                .isEqualTo(1);
    }
}
