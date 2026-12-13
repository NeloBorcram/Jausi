package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.json.JsonMapper;

/**
 * Registrierung begrenzen (issue #183): POST /api/account is limited per client address (5 within
 * 15 minutes) and in total (50 within 15 minutes), answered like the login lock (ADR-0007). Every
 * test starts in a fresh window, so registrations of earlier tests do not count.
 */
@ApiTest
@TestPropertySource(
        properties = {"jausi.registration-limit.per-client=5", "jausi.registration-limit.total=50"})
class RegistrationLimitTest {
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private static final int PER_CLIENT = 5;
    private static final int TOTAL = 50;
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

    @BeforeEach
    void startInAFreshWindow() {
        clock.advance(WINDOW.plusSeconds(1));
    }

    private static String newEmail() {
        return "reg-" + UUID.randomUUID() + "@example.org";
    }

    private ApiResponse registerFrom(String clientAddress) {
        return registerFrom(clientAddress, newEmail());
    }

    private void registerOk(String clientAddress, int times) {
        for (int i = 0; i < times; i++) {
            ApiResponse response = registerFrom(clientAddress);
            assertThat(response.status()).as("registration %d: %s", i + 1, response).isEqualTo(201);
        }
    }

    private static void assertLimited(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(429);
        assertThat(response.errorCode()).isEqualTo("TOO_MANY_ATTEMPTS");
        assertThat(response.json().path("error").has("fields")).as(response.toString()).isFalse();
        String retryAfter = response.headers().firstValue("Retry-After").orElse("");
        assertThat(retryAfter).as("Retry-After header").matches("\\d+");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, WINDOW.toSeconds());
    }

    @Test
    void theSixthRegistrationFromOneClientAddressIsRefused() {
        registerOk("198.51.100.1", PER_CLIENT);

        assertLimited(registerFrom("198.51.100.1"));
    }

    @Test
    void aRefusedRegistrationCreatesNoAccount() {
        registerOk("198.51.100.2", PER_CLIENT);
        String email = newEmail();
        assertLimited(registerFrom("198.51.100.2", email));

        clock.advance(WINDOW.plusSeconds(1));
        ApiResponse response = registerFrom("198.51.100.2", email);

        assertThat(response.status()).as("e-mail still free: " + response).isEqualTo(201);
    }

    @Test
    void anotherClientAddressCanStillRegister() {
        registerOk("198.51.100.3", PER_CLIENT);
        assertLimited(registerFrom("198.51.100.3"));

        assertThat(registerFrom("198.51.100.4").status()).isEqualTo(201);
    }

    @Test
    void registrationWorksAgainWhenTheWindowHasPassed() {
        registerOk("198.51.100.5", PER_CLIENT);
        assertLimited(registerFrom("198.51.100.5"));

        clock.advance(WINDOW.plusSeconds(1));

        assertThat(registerFrom("198.51.100.5").status()).isEqualTo(201);
    }

    @Test
    void registrationsOlderThanTheWindowDoNotCount() {
        registerOk("198.51.100.6", PER_CLIENT - 1);
        clock.advance(WINDOW.plusSeconds(1));
        registerOk("198.51.100.6", PER_CLIENT);

        assertLimited(registerFrom("198.51.100.6"));
    }

    @Test
    void invalidRegistrationsAreLimitedToo() {
        for (int i = 0; i < PER_CLIENT; i++) {
            registerFrom("198.51.100.7", "not-an-email");
        }

        assertLimited(registerFrom("198.51.100.7"));
    }

    @Test
    void theTotalLimitHoldsAcrossClientAddresses() {
        for (int i = 0; i < TOTAL; i++) {
            ApiResponse response = registerFrom("192.0.2." + (i + 1));
            assertThat(response.status()).as("registration %d: %s", i + 1, response).isEqualTo(201);
        }

        assertLimited(registerFrom("192.0.2.200"));

        clock.advance(WINDOW.plusSeconds(1));
        assertThat(registerFrom("192.0.2.201").status()).isEqualTo(201);
    }

    @Test
    void concurrentRegistrationsFromOneAddressLetAtMostFiveThrough() throws Exception {
        int requests = 30;
        ExecutorService pool = Executors.newFixedThreadPool(requests);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<ApiResponse>> results = new ArrayList<>();
        try {
            for (int i = 0; i < requests; i++) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return registerFrom("198.51.100.8");
                        }));
            }
            start.countDown();
            int created = 0;
            int limited = 0;
            for (Future<ApiResponse> result : results) {
                int status = result.get().status();
                if (status == 201) {
                    created++;
                } else if (status == 429) {
                    limited++;
                }
            }
            assertThat(created).as("registrations that got through").isBetween(1, PER_CLIENT);
            assertThat(created + limited).as("every answer is 201 or 429").isEqualTo(requests);
        } finally {
            pool.shutdownNow();
        }
    }

    /** POST /api/account without a session, claiming to come from {@code clientAddress}. */
    private ApiResponse registerFrom(String clientAddress, String email) {
        try {
            ApiClient client = new ApiClient(port);
            String token = client.csrfToken();
            String cookies =
                    client.cookies().entrySet().stream()
                            .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                            .collect(Collectors.joining("; "));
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
                                            .POST(
                                                    HttpRequest.BodyPublishers.ofString(
                                                            JSON.writeValueAsString(
                                                                    credentials(
                                                                            email, "secret123"))))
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
