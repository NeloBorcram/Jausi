package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Issue #34, login throttling (OWASP ASVS 6.3.1): five failed logins for the same e-mail from the
 * same client IP within 15 minutes block POST /api/session for 15 minutes. Time is a Clock bean
 * that these tests advance; every test uses its own e-mail addresses, so tests do not influence
 * each other (all test clients share the IP 127.0.0.1).
 */
@ApiTest
class LoginThrottlingTest {
    private static final Duration WINDOW = Duration.ofMinutes(15);

    @TestConfiguration
    static class ControlledTime {
        @Bean
        @Primary
        MutableClock testClock() {
            return new MutableClock();
        }
    }

    /** A clock that only moves when a test advances it. */
    static final class MutableClock extends Clock {
        private volatile Instant now = Instant.parse("2026-12-03T10:00:00Z");

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    @LocalServerPort int port;
    @Autowired MutableClock clock;

    private ApiResponse login(String email, String password) {
        return new ApiClient(port).post("/api/session", credentials(email, password));
    }

    private void failTimes(String email, int times) {
        for (int i = 0; i < times; i++) {
            ApiResponse response = login(email, "wrong-password-" + i);
            assertThat(response.status())
                    .as("failed attempt %d: %s", i + 1, response)
                    .isEqualTo(401);
            assertThat(response.errorCode()).isEqualTo("LOGIN_FAILED");
        }
    }

    private void assertBlocked(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(429);
        assertThat(response.errorCode()).isEqualTo("TOO_MANY_ATTEMPTS");
        String retryAfter = response.headers().firstValue("Retry-After").orElse("");
        assertThat(retryAfter).as("Retry-After header").matches("\\d+");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, WINDOW.toSeconds());
    }

    @Test
    void sixthLoginAfterFiveFailuresIsRefusedEvenWithCorrectPassword() {
        TestAccount account = TestAccount.register(port);

        failTimes(account.email(), 5);

        assertBlocked(login(account.email(), account.password()));
    }

    @Test
    void wrongPasswordWhileBlockedIsAlsoRefusedWithTooManyAttempts() {
        TestAccount account = TestAccount.register(port);
        failTimes(account.email(), 5);

        assertBlocked(login(account.email(), "still-wrong-password"));
    }

    @Test
    void fourFailuresDoNotBlock() {
        TestAccount account = TestAccount.register(port);

        failTimes(account.email(), 4);

        ApiResponse response = login(account.email(), account.password());
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void blockLastsFifteenMinutesThenLoginWorksAgain() {
        TestAccount account = TestAccount.register(port);
        failTimes(account.email(), 5);

        clock.advance(Duration.ofMinutes(14));
        assertBlocked(login(account.email(), account.password()));

        clock.advance(Duration.ofMinutes(1).plusSeconds(1));
        ApiResponse response = login(account.email(), account.password());
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void retryAfterCountsDownWithTheClock() {
        TestAccount account = TestAccount.register(port);
        failTimes(account.email(), 5);
        long first =
                Long.parseLong(
                        login(account.email(), account.password())
                                .headers()
                                .firstValue("Retry-After")
                                .orElseThrow());

        clock.advance(Duration.ofMinutes(5));
        long later =
                Long.parseLong(
                        login(account.email(), account.password())
                                .headers()
                                .firstValue("Retry-After")
                                .orElseThrow());

        assertThat(later).isLessThan(first);
        assertThat(first - later).isBetween(299L, 301L);
    }

    @Test
    void failuresOlderThanFifteenMinutesDoNotCount() {
        TestAccount account = TestAccount.register(port);
        failTimes(account.email(), 4);

        clock.advance(WINDOW.plusSeconds(1));
        failTimes(account.email(), 4);

        ApiResponse response = login(account.email(), account.password());
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void otherEmailFromSameIpIsNotBlocked() {
        TestAccount blocked = TestAccount.register(port);
        TestAccount other = TestAccount.register(port);
        failTimes(blocked.email(), 5);

        ApiResponse response = login(other.email(), other.password());

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void successfulLoginResetsTheCounter() {
        TestAccount account = TestAccount.register(port);
        failTimes(account.email(), 4);
        assertThat(login(account.email(), account.password()).status()).isEqualTo(200);

        failTimes(account.email(), 4);

        ApiResponse response = login(account.email(), account.password());
        assertThat(response.status())
                .as("8 failures in total, but never 5 in a row: %s", response)
                .isEqualTo(200);
    }

    @Test
    void unknownEmailIsThrottledLikeAKnownOneWithoutRevealingWhich() {
        TestAccount known = TestAccount.register(port);
        String unknown = TestAccount.uniqueEmail();
        failTimes(known.email(), 5);
        failTimes(unknown, 5);

        ApiResponse knownBlocked = login(known.email(), "wrong-password");
        ApiResponse unknownBlocked = login(unknown, "wrong-password");

        assertBlocked(knownBlocked);
        assertBlocked(unknownBlocked);
        assertThat(unknownBlocked.body()).isEqualTo(knownBlocked.body());
    }

    @Test
    void emailIsNormalizedBeforeCounting() {
        TestAccount account = TestAccount.register(port);
        failTimes("  " + account.email().toUpperCase() + " ", 5);

        assertBlocked(login(account.email(), account.password()));
    }
}
