package at.jausi.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;

/** Issue #34: bookkeeping of {@link LoginAttempts} that is hard to observe over HTTP. */
class LoginAttemptsAccountingTest {
    private static final String EMAIL = "reservation@example.org";

    @Test
    void refusalByThePerEmailLimitKeepsEarlierFailuresOfTheClient() {
        LoginThrottlingTest.MutableClock clock = new LoginThrottlingTest.MutableClock();
        LoginAttempts attempts = new LoginAttempts(clock);
        for (int i = 1; i <= 16; i++) {
            assertThat(attempts.tryAcquire(EMAIL, "198.51.100." + i)).isZero();
        }
        clock.advance(Duration.ofMinutes(5));
        for (int i = 0; i < 4; i++) {
            assertThat(attempts.tryAcquire(EMAIL, "203.0.113.1"))
                    .as("failure %d of client A", i + 1)
                    .isZero();
        }
        // the 20th attempt in the window: the e-mail is blocked for all clients
        clock.advance(Duration.ofMinutes(1));
        assertThat(attempts.tryAcquire(EMAIL, "203.0.113.2")).as("other client").isPositive();
        assertThat(attempts.tryAcquire(EMAIL, "203.0.113.1")).as("client A, refused").isPositive();

        // the 16 older failures are out of the window now, the block is over, client A's four
        // remain
        clock.advance(Duration.ofMinutes(14));
        assertThat(attempts.tryAcquire(EMAIL, "203.0.113.1"))
                .as("fifth failure of client A")
                .isZero();
        assertThat(attempts.tryAcquire(EMAIL, "203.0.113.1"))
                .as(
                        "client A has used its five attempts; the refusal must not have erased its earlier failures")
                .isPositive();
    }
}
