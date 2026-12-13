package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.TestPropertySource;

/**
 * Issue #34: when the store of tracked e-mail addresses is full, logins for addresses that cannot
 * be tracked are refused (fail closed) until entries expire. The capacity is a property (100,000 in
 * production) so that a test can fill the store with three e-mails.
 */
@ApiTest
@TestPropertySource(properties = "jausi.login-attempts.max-entries=3")
class LoginAttemptsStoreTest {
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

    @Test
    void fullStoreRefusesUntrackedEmailUntilEntriesExpire() {
        for (int i = 0; i < 3; i++) {
            ApiResponse failed =
                    new ApiClient(port)
                            .post(
                                    "/api/session",
                                    credentials(TestAccount.uniqueEmail(), "wrong-password"));
            assertThat(failed.status()).as(failed.toString()).isEqualTo(401);
        }
        TestAccount fourth = TestAccount.register(port);

        ApiResponse refused =
                new ApiClient(port)
                        .post("/api/session", credentials(fourth.email(), fourth.password()));

        assertThat(refused.status()).as(refused.toString()).isEqualTo(429);
        assertThat(refused.errorCode()).isEqualTo("TOO_MANY_ATTEMPTS");
        String retryAfter = refused.headers().firstValue("Retry-After").orElse("");
        assertThat(retryAfter).as("Retry-After header").matches("\\d+");
        assertThat(Long.parseLong(retryAfter)).isPositive();

        clock.advance(Duration.ofMinutes(15).plusSeconds(1));

        ApiResponse allowed =
                new ApiClient(port)
                        .post("/api/session", credentials(fourth.email(), fourth.password()));
        assertThat(allowed.status()).as(allowed.toString()).isEqualTo(200);
    }
}
