package at.jausi.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.stereotype.Component;

/**
 * Throttles logins (OWASP ASVS 6.3.1, issue #34). Two counters, both over a 15 minute window:
 * five attempts per normalized e-mail and client address, and twenty per e-mail across all
 * addresses (the address can be forged, so it is not relied on alone). Either one blocks
 * further attempts for 15 minutes.
 *
 * <p>An attempt is reserved <em>before</em> the password is checked ({@link #tryAcquire}), inside
 * {@link ConcurrentHashMap#compute}, so concurrent requests cannot exceed a limit. A successful
 * login gives the reservation back ({@link #release}); a failed one simply stays counted.
 *
 * <p>State is in memory (single instance). Each map holds at most {@value #MAX_ENTRIES} entries;
 * when the per-client map is full, only the per-e-mail counter applies to new clients.
 * Callers must pass e-mails of at most 254 characters, which bounds the key size.
 */
@Component
public class LoginAttempts {
    static final int MAX_PER_CLIENT = 5;
    static final int MAX_PER_EMAIL = 20;
    static final int MAX_ENTRIES = 10_000;
    static final Duration WINDOW = Duration.ofMinutes(15);
    private static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);

    private final Clock clock;
    private final ConcurrentHashMap<String, Entry> perClient = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Entry> perEmail = new ConcurrentHashMap<>();
    private final AtomicReference<Instant> lastSweep;

    LoginAttempts(Clock clock) {
        this.clock = clock;
        this.lastSweep = new AtomicReference<>(clock.instant());
    }

    /**
     * Reserves one login attempt.
     *
     * @return 0 if the attempt may proceed (it is now counted), otherwise the seconds until
     *     the next attempt is allowed (at least 1)
     */
    public long tryAcquire(String email, String clientIp) {
        Instant now = clock.instant();
        sweepIfDue(now);
        String clientKey = email + '\n' + clientIp;
        long clientRetry = reserve(perClient, clientKey, MAX_PER_CLIENT, now);
        if (clientRetry > 0) {
            // Not counted against the per-e-mail limit: refused attempts do not use it up.
            return Math.max(clientRetry, remaining(perEmail.get(email), now));
        }
        long emailRetry = reserve(perEmail, email, MAX_PER_EMAIL, now);
        if (emailRetry > 0) {
            giveBack(perClient, clientKey, true);
            return emailRetry;
        }
        return 0;
    }

    /** Gives the reservation back after a successful login. */
    public void release(String email, String clientIp) {
        giveBack(perClient, email + '\n' + clientIp, true);
        giveBack(perEmail, email, false);
    }

    /** Number of stored throttle entries (for tests). */
    int size() {
        return perClient.size() + perEmail.size();
    }

    /** Forgets all state (for tests). */
    void reset() {
        perClient.clear();
        perEmail.clear();
    }

    private static long reserve(ConcurrentHashMap<String, Entry> map, String key, int limit, Instant now) {
        long[] retry = {0};
        map.compute(key, (k, existing) -> {
            Entry entry = existing;
            if (entry == null) {
                if (map.size() >= MAX_ENTRIES) {
                    return null; // map full: this key is not tracked
                }
                entry = new Entry();
            }
            entry.dropOlderThan(now.minus(WINDOW));
            if (entry.blockedUntil != null) {
                if (now.isBefore(entry.blockedUntil)) {
                    retry[0] = remaining(entry, now);
                    return entry;
                }
                entry.blockedUntil = null;
            }
            entry.failures.addLast(now);
            if (entry.failures.size() >= limit) {
                entry.blockedUntil = now.plus(WINDOW);
            }
            return entry;
        });
        return retry[0];
    }

    private static void giveBack(ConcurrentHashMap<String, Entry> map, String key, boolean forget) {
        map.computeIfPresent(key, (k, entry) -> {
            if (forget) {
                return null;
            }
            entry.failures.pollLast();
            if (entry.blockedUntil != null && entry.failures.size() < MAX_PER_EMAIL) {
                entry.blockedUntil = null;
            }
            return entry.failures.isEmpty() ? null : entry;
        });
    }

    private static long remaining(Entry entry, Instant now) {
        if (entry == null || entry.blockedUntil == null || !now.isBefore(entry.blockedUntil)) {
            return 0;
        }
        return Math.max(1, (Duration.between(now, entry.blockedUntil).toMillis() + 999) / 1000);
    }

    /** Drops expired entries, at most once per interval; each removal is atomic per key. */
    private void sweepIfDue(Instant now) {
        Instant last = lastSweep.get();
        if (now.isBefore(last.plus(SWEEP_INTERVAL)) || !lastSweep.compareAndSet(last, now)) {
            return;
        }
        sweep(perClient, now);
        sweep(perEmail, now);
    }

    private static void sweep(ConcurrentHashMap<String, Entry> map, Instant now) {
        Instant cutoff = now.minus(WINDOW);
        for (String key : map.keySet()) {
            map.computeIfPresent(key, (k, entry) -> {
                entry.dropOlderThan(cutoff);
                boolean unblocked = entry.blockedUntil == null || !now.isBefore(entry.blockedUntil);
                return unblocked && entry.failures.isEmpty() ? null : entry;
            });
        }
    }

    /** Only touched inside compute/computeIfPresent of its map, so it needs no lock of its own. */
    private static final class Entry {
        final Deque<Instant> failures = new ArrayDeque<>();
        Instant blockedUntil;

        void dropOlderThan(Instant cutoff) {
            while (!failures.isEmpty() && failures.peekFirst().isBefore(cutoff)) {
                failures.removeFirst();
            }
        }
    }
}
