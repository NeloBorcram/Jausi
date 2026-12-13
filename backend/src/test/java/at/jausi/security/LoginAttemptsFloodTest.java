package at.jausi.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;

/**
 * Performance guard for issue #34: once the store is full, refusing further e-mails must stay
 * cheap, so that a flood of new addresses cannot burn CPU (each refusal must not sweep the whole
 * store).
 */
class LoginAttemptsFloodTest {
    private static final int CAPACITY = 10_000;
    private static final int FLOOD = 10_000;

    @Test
    void refusalsForUntrackedEmailsStayCheapWhenTheStoreIsFull() {
        LoginThrottlingTest.MutableClock clock = new LoginThrottlingTest.MutableClock();
        LoginAttempts attempts = new LoginAttempts(clock, CAPACITY);
        for (int i = 0; i < CAPACITY; i++) {
            assertThat(attempts.tryAcquire("tracked" + i + "@example.org", "203.0.113.1")).isZero();
        }

        long start = System.nanoTime();
        for (int i = 0; i < FLOOD; i++) {
            assertThat(attempts.tryAcquire("flood" + i + "@example.org", "198.51.100." + (i % 200)))
                    .as("flood attempt " + i)
                    .isPositive();
        }
        Duration elapsed = Duration.ofNanos(System.nanoTime() - start);

        assertThat(elapsed).as("10,000 refusals").isLessThan(Duration.ofMillis(1_500));
    }
}
