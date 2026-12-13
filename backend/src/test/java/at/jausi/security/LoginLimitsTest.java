package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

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
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import tools.jackson.databind.json.JsonMapper;

/**
 * Issue #34, second round: a limit per e-mail across all client addresses (the address header can
 * be forged), concurrent attempts, and over-long e-mail addresses at login.
 */
@ApiTest
class LoginLimitsTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();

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
    @Autowired LoginAttempts attempts;

    /** One login request that claims to come from {@code clientAddress} (X-Forwarded-For). */
    private ApiResponse loginFrom(String clientAddress, String email, String password) {
        try {
            HttpClient http = HttpClient.newHttpClient();
            URI base = URI.create("http://localhost:" + port);
            HttpResponse<String> first =
                    http.send(
                            HttpRequest.newBuilder(base.resolve("/api/session"))
                                    .header("Accept", "application/json")
                                    .GET()
                                    .build(),
                            HttpResponse.BodyHandlers.ofString());
            String token =
                    first.headers().allValues("set-cookie").stream()
                            .filter(cookie -> cookie.startsWith(ApiClient.CSRF_COOKIE + "="))
                            .map(cookie ->
                                    cookie.split(";")[0].substring(
                                            ApiClient.CSRF_COOKIE.length() + 1))
                            .findFirst()
                            .orElseThrow();
            HttpResponse<String> response =
                    http.send(
                            HttpRequest.newBuilder(base.resolve("/api/session"))
                                    .header("Accept", "application/json")
                                    .header("Content-Type", "application/json")
                                    .header("Cookie", ApiClient.CSRF_COOKIE + "=" + token)
                                    .header(ApiClient.CSRF_HEADER, token)
                                    .header("X-Forwarded-For", clientAddress)
                                    .POST(
                                            HttpRequest.BodyPublishers.ofString(
                                                    JSON.writeValueAsString(
                                                            credentials(email, password))))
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

    private static String address(int number) {
        return "203.0.113." + number;
    }

    private void assertBlocked(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(429);
        assertThat(response.errorCode()).isEqualTo("TOO_MANY_ATTEMPTS");
        String retryAfter = response.headers().firstValue("Retry-After").orElse("");
        assertThat(retryAfter).as("Retry-After header").matches("\\d+");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, Duration.ofMinutes(15).toSeconds());
    }

    @Test
    void twentyFailuresFromTwentyAddressesBlockTheEmailForEveryAddress() {
        TestAccount account = TestAccount.register(port);
        for (int i = 1; i <= 20; i++) {
            ApiResponse failed = loginFrom(address(i), account.email(), "wrong-password");
            assertThat(failed.status()).as("failure %d: %s", i, failed).isEqualTo(401);
        }

        assertBlocked(loginFrom(address(100), account.email(), account.password()));
    }

    @Test
    void nineteenFailuresFromNineteenAddressesDoNotBlock() {
        TestAccount account = TestAccount.register(port);
        for (int i = 1; i <= 19; i++) {
            ApiResponse failed = loginFrom(address(i), account.email(), "wrong-password");
            assertThat(failed.status()).as("failure %d: %s", i, failed).isEqualTo(401);
        }

        ApiResponse response = loginFrom(address(100), account.email(), account.password());
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void perEmailLimitEndsAfterFifteenMinutes() {
        TestAccount account = TestAccount.register(port);
        for (int i = 1; i <= 20; i++) {
            loginFrom(address(i), account.email(), "wrong-password");
        }
        clock.advance(Duration.ofMinutes(15).plusSeconds(1));

        ApiResponse response = loginFrom(address(100), account.email(), account.password());
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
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
                Callable<ApiResponse> attempt =
                        () -> {
                            start.await();
                            return new ApiClient(port)
                                    .post(
                                            "/api/session",
                                            credentials(account.email(), "wrong-password"));
                        };
                results.add(pool.submit(attempt));
            }
            start.countDown();
            int failed = 0;
            int blocked = 0;
            for (Future<ApiResponse> result : results) {
                ApiResponse response = result.get();
                if (response.status() == 401) {
                    failed++;
                } else if (response.status() == 429) {
                    blocked++;
                }
            }
            assertThat(failed).as("password checks that got through").isBetween(1, 5);
            assertThat(failed + blocked).as("every answer is 401 or 429").isEqualTo(requests);
        } finally {
            pool.shutdownNow();
        }

        assertBlocked(
                new ApiClient(port)
                        .post("/api/session", credentials(account.email(), account.password())));
    }

    @Test
    void overlongEmailAtLoginFailsAsLoginFailedWithoutCreatingThrottleEntries() {
        int before = attempts.size();

        for (int i = 0; i < 50; i++) {
            String email = "a".repeat(255 + i) + "@example.org";
            ApiResponse response =
                    new ApiClient(port).post("/api/session", credentials(email, "wrong-password"));
            assertThat(response.status()).as(response.toString()).isEqualTo(401);
            assertThat(response.errorCode()).isEqualTo("LOGIN_FAILED");
        }

        assertThat(attempts.size())
                .as("throttle entries created by over-long e-mails")
                .isEqualTo(before);
    }
}
