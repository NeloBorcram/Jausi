package at.jausi.security;

import java.time.Duration;
import java.time.Instant;

/** Constants and helpers shared by the login throttle and the registration limit (ADR-0007). */
final class RateLimits {
    /** Attempts count, and a block lasts, this long. */
    static final Duration WINDOW = Duration.ofMinutes(15);

    /** Expired entries are removed from memory at most this often. */
    static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);

    /** Longest textual form of an IP address. */
    private static final int MAX_ADDRESS_LENGTH = 45;

    private RateLimits() {}

    /**
     * The client address cut to {@link #MAX_ADDRESS_LENGTH}, so that keys stay small; null is "".
     */
    static String clientAddress(String address) {
        return address == null
                ? ""
                : address.substring(0, Math.min(address.length(), MAX_ADDRESS_LENGTH));
    }

    /** Whole seconds from now until the later time, rounded up and at least 1 (Retry-After). */
    static long secondsUntil(Instant now, Instant later) {
        return Math.max(1, (Duration.between(now, later).toMillis() + 999) / 1000);
    }
}
