package at.jausi.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Counts failed logins per normalized e-mail and client IP (OWASP ASVS 6.3.1, issue #34):
 * five failures within 15 minutes block further attempts for 15 minutes.
 * State is kept in memory (single instance); entries whose window expired are dropped
 * whenever a failure is recorded, so the map cannot grow without bound.
 */
@Component
public class LoginAttempts {
    static final int MAX_FAILURES = 5;
    static final Duration WINDOW = Duration.ofMinutes(15);

    private final Clock clock;
    private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();

    LoginAttempts(Clock clock) {
        this.clock = clock;
    }

    /** True if further logins for this e-mail from this client are currently refused. */
    public boolean isBlocked(String email, String clientIp) {
        return retryAfterSeconds(email, clientIp) > 0;
    }

    /** Seconds until the next attempt is allowed (Retry-After), at least 1 while blocked, else 0. */
    public long retryAfterSeconds(String email, String clientIp) {
        Entry entry = entries.get(key(email, clientIp));
        if (entry == null) {
            return 0;
        }
        Instant now = clock.instant();
        synchronized (entry) {
            if (entry.blockedUntil == null || !now.isBefore(entry.blockedUntil)) {
                return 0;
            }
            long millis = Duration.between(now, entry.blockedUntil).toMillis();
            return Math.max(1, (millis + 999) / 1000);
        }
    }

    /** Records one failed login (known and unknown e-mail alike). */
    public void recordFailure(String email, String clientIp) {
        Instant now = clock.instant();
        entries.compute(key(email, clientIp), (key, existing) -> {
            Entry entry = existing == null ? new Entry() : existing;
            synchronized (entry) {
                entry.dropOlderThan(now.minus(WINDOW));
                entry.failures.addLast(now);
                if (entry.failures.size() >= MAX_FAILURES) {
                    entry.blockedUntil = now.plus(WINDOW);
                }
            }
            return entry;
        });
        removeExpired(now);
    }

    /** Clears the counter after a successful login. */
    public void recordSuccess(String email, String clientIp) {
        entries.remove(key(email, clientIp));
    }

    /** Number of stored throttle entries (for tests). */
    int size() {
        return entries.size();
    }

    /** Forgets all state (for tests). */
    void reset() {
        entries.clear();
    }

    private void removeExpired(Instant now) {
        Instant cutoff = now.minus(WINDOW);
        entries.entrySet().removeIf(mapEntry -> {
            Entry entry = mapEntry.getValue();
            synchronized (entry) {
                entry.dropOlderThan(cutoff);
                boolean unblocked = entry.blockedUntil == null || !now.isBefore(entry.blockedUntil);
                return unblocked && entry.failures.isEmpty();
            }
        });
    }

    private static String key(String email, String clientIp) {
        return email + '\n' + clientIp;
    }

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
