package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import tools.jackson.databind.json.JsonMapper;

/**
 * The password check of DELETE /api/account has its own limit: five wrong passwords per account
 * within 15 minutes, whatever the client address. It is independent of the login lock (ADR-0007).
 */
@ApiTest
class AccountDeletionThrottlingTest {
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String WRONG = "wrong-password";

    @TestConfiguration
    static class ControlledTime {
        @Bean
        @Primary
        LoginThrottlingTest.MutableClock testClock() {
            return new LoginThrottlingTest.MutableClock();
        }
    }

    @LocalServerPort int port;
    @Autowired LoginThrottlingTest.MutableClock clock;
    @MockitoSpyBean PasswordEncoder passwordEncoder;

    private static ApiResponse delete(TestAccount account, String password) {
        return account.client().delete("/api/account", Map.of("password", password));
    }

    private ApiResponse login(String email, String password) {
        return new ApiClient(port).post("/api/session", credentials(email, password));
    }

    private static void failDeletions(TestAccount account, int times) {
        for (int i = 0; i < times; i++) {
            assertWrongPassword(delete(account, WRONG));
        }
    }

    private void failLogins(TestAccount account, int times) {
        for (int i = 0; i < times; i++) {
            ApiResponse response = login(account.email(), WRONG);
            assertThat(response.status()).as(response.toString()).isEqualTo(401);
        }
    }

    private static void assertWrongPassword(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("password", "WRONG_PASSWORD"))
                .as(response.toString())
                .isTrue();
    }

    private static void assertBlocked(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(429);
        assertThat(response.errorCode()).isEqualTo("TOO_MANY_ATTEMPTS");
        assertThat(response.json().path("error").has("fields")).as(response.toString()).isFalse();
        String retryAfter = response.headers().firstValue("Retry-After").orElse("");
        assertThat(retryAfter).as("Retry-After header").matches("\\d+");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, WINDOW.toSeconds());
    }

    private static void assertAccountAndSessionKept(TestAccount account) {
        assertThat(account.client().get("/api/session").status())
                .as("account and session kept")
                .isEqualTo(200);
    }

    @Test
    void afterFiveWrongPasswordsDeletionIsRefusedEvenWithTheCorrectOne() {
        TestAccount account = TestAccount.register(port);
        failDeletions(account, 5);

        assertBlocked(delete(account, WRONG));
        assertBlocked(delete(account, account.password()));
        assertAccountAndSessionKept(account);
    }

    @Test
    void correctPasswordStillDeletesAfterFourWrongOnes() {
        TestAccount account = TestAccount.register(port);
        failDeletions(account, 4);

        ApiResponse response = delete(account, account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void deletionWorksAgainWhenTheLockHasExpired() {
        TestAccount account = TestAccount.register(port);
        failDeletions(account, 5);
        assertBlocked(delete(account, account.password()));

        clock.advance(WINDOW.plusSeconds(1));
        ApiResponse response = delete(account, account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void failedLoginsDoNotBlockDeletion() {
        TestAccount account = TestAccount.register(port);
        failLogins(account, 5);
        assertThat(login(account.email(), account.password()).status())
                .as("login is locked")
                .isEqualTo(429);

        ApiResponse response = delete(account, account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void failedDeletionPasswordsDoNotBlockLogin() {
        TestAccount account = TestAccount.register(port);
        failDeletions(account, 5);
        assertBlocked(delete(account, account.password()));

        ApiResponse response = login(account.email(), account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void failedLoginsAndFailedDeletionsAreNotAddedUp() {
        TestAccount account = TestAccount.register(port);
        failLogins(account, 4);
        failDeletions(account, 4);

        assertThat(login(account.email(), account.password()).status()).as("login").isEqualTo(200);
        assertThat(delete(account, account.password()).status()).as("deletion").isEqualTo(204);
    }

    @Test
    void theLimitCountsPerAccountAcrossClientAddresses() {
        TestAccount account = TestAccount.register(port);
        for (int i = 1; i <= 5; i++) {
            assertWrongPassword(deleteFrom("203.0.113." + i, account, WRONG));
        }

        assertBlocked(deleteFrom("203.0.113.100", account, account.password()));
        assertAccountAndSessionKept(account);
    }

    @Test
    void wrongPasswordsOlderThanFifteenMinutesDoNotCount() {
        TestAccount account = TestAccount.register(port);
        failDeletions(account, 4);
        clock.advance(WINDOW.plusSeconds(1));
        failDeletions(account, 4);

        ApiResponse response = delete(account, account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void thirtyConcurrentWrongPasswordsLetAtMostFiveChecksThrough() throws Exception {
        TestAccount account = TestAccount.register(port);
        int requests = 30;
        ExecutorService pool = Executors.newFixedThreadPool(requests);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<ApiResponse>> results = new ArrayList<>();
        try {
            for (int i = 0; i < requests; i++) {
                ApiClient client = account.client().copy();
                Callable<ApiResponse> attempt =
                        () -> {
                            start.await();
                            return client.delete("/api/account", Map.of("password", WRONG));
                        };
                results.add(pool.submit(attempt));
            }
            start.countDown();
            int checked = 0;
            int blocked = 0;
            for (Future<ApiResponse> result : results) {
                ApiResponse response = result.get();
                if (response.status() == 400) {
                    checked++;
                } else if (response.status() == 429) {
                    blocked++;
                }
            }
            assertThat(checked).as("password checks that got through").isBetween(1, 5);
            assertThat(checked + blocked).as("every answer is 400 or 429").isEqualTo(requests);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void infrastructureErrorsDuringThePasswordCheckAreNotCounted() {
        TestAccount account = TestAccount.register(port);
        Mockito.doThrow(new QueryTimeoutException("database unavailable"))
                .when(passwordEncoder)
                .matches(any(), anyString());
        try {
            for (int i = 0; i < 6; i++) {
                ApiResponse response = delete(account, account.password());
                assertThat(response.status()).as("error %d: %s", i + 1, response).isEqualTo(500);
            }
        } finally {
            Mockito.reset(passwordEncoder);
        }

        ApiResponse response = delete(account, account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void aSuccessfulDeletionIsNotCountedAsAFailure() {
        TestAccount account = TestAccount.register(port);
        failDeletions(account, 4);
        assertThat(delete(account, account.password()).status()).isEqualTo(204);
        ApiClient client = new ApiClient(port);
        ApiResponse again =
                client.post("/api/account", credentials(account.email(), account.password()));
        assertThat(again.status()).as(again.toString()).isEqualTo(201);

        ApiResponse response =
                client.delete("/api/account", Map.of("password", account.password()));

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void passwordsTooLongToBeCheckedAreNotCounted() {
        TestAccount account = TestAccount.register(port);
        for (int i = 0; i < 6; i++) {
            ApiResponse response = delete(account, "q".repeat(73));
            assertThat(response.hasFieldError("password", "TOO_LONG"))
                    .as(response.toString())
                    .isTrue();
        }

        ApiResponse response = delete(account, account.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    @Test
    void theLockOfOneAccountDoesNotAffectAnother() {
        TestAccount first = TestAccount.register(port);
        TestAccount other = TestAccount.register(port);
        failDeletions(first, 5);

        ApiResponse response = delete(other, other.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
    }

    /**
     * DELETE /api/account with the account's session, claiming to come from {@code clientAddress}.
     */
    private ApiResponse deleteFrom(String clientAddress, TestAccount account, String password) {
        String token = account.client().csrfToken();
        String cookies =
                account.client().cookies().entrySet().stream()
                        .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                        .collect(Collectors.joining("; "));
        try {
            HttpResponse<String> response =
                    HttpClient.newHttpClient()
                            .send(
                                    HttpRequest.newBuilder(
                                                    URI.create(
                                                            "http://localhost:"
                                                                    + port
                                                                    + "/api/account"))
                                            .header("Accept", "application/json")
                                            .header("Content-Type", "application/json")
                                            .header("Cookie", cookies)
                                            .header(ApiClient.CSRF_HEADER, token)
                                            .header("X-Forwarded-For", clientAddress)
                                            .method(
                                                    "DELETE",
                                                    HttpRequest.BodyPublishers.ofString(
                                                            JSON.writeValueAsString(
                                                                    Map.of("password", password))))
                                            .build(),
                                    HttpResponse.BodyHandlers.ofString());
            return new ApiResponse(response.statusCode(), response.headers(), response.body());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
