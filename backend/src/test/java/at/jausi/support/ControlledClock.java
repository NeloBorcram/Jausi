package at.jausi.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Replaces the clock of the application by a {@link MutableClock}. Classes that import it and need
 * nothing else share one application context, so they must use their own accounts and may only move
 * the time forward.
 */
@TestConfiguration(proxyBeanMethods = false)
public class ControlledClock {
    @Bean
    @Primary
    MutableClock testClock() {
        return new MutableClock();
    }
}
