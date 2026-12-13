package at.jausi.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Throttles logins (OWASP ASVS 6.3.1, issue #34). Two counters, both over a 15 minute window: five
 * attempts per normalized e-mail and client address, and twenty per e-mail across all addresses
 * (the address can be forged, so it is not relied on alone). Either one blocks further attempts for
 * 15 minutes.
 *
 * <p>An attempt is reserved <em>before</em> the password is checked ({@link #tryAcquire}), inside
 * {@link ConcurrentHashMap#compute}, so concurrent requests cannot exceed a limit. A successful
 * login gives the reservation back ({@link #release}); a failed one simply stays counted.
 *
 * <p>The password check of account deletion has its own counter: five wrong passwords per account
 * within the same window, independent of the two login counters. It is reserved the same way.
 *
 * <p>State is in memory (single instance). Each map holds at most {@code
 * jausi.login-attempts.max-entries} entries (default {@value #DEFAULT_MAX_ENTRIES}). When the
 * per-client map is full, only the per-e-mail counter applies to new clients. A full per-account
 * deletion map does not track further accounts. When the per-e-mail map is full, logins for e-mails
 * that are not tracked yet are refused (fail closed) until entries expire. Callers must pass
 * e-mails of at most 254 characters; client addresses are cut to {@value #MAX_ADDRESS_LENGTH}
 * characters. Together this bounds the key size.
 */
@Component
public class LoginAttempts {
    static final int MAX_PER_CLIENT = 5;
    static final int MAX_PER_EMAIL = 20;
    static final int MAX_PER_DELETION = 5;
    static final int DEFAULT_MAX_ENTRIES = 100_000;

    /** Longest textual form of an IP address. */
    private static final int MAX_ADDRESS_LENGTH = 45;

    static final Duration WINDOW = Duration.ofMinutes(15);
    private static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);

    /** While the per-e-mail store is full, it is swept at most this often. */
    private static final Duration FULL_SWEEP_INTERVAL = Duration.ofSeconds(1);

    private final Clock clock;
    private final ConcurrentHashMap<String, Entry> perClient = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Entry> perEmail = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Entry> perDeletion = new ConcurrentHashMap<>();
    private final AtomicReference<Instant> lastSweep;
    private final int maxEntries;
    private final Object fullSweepLock = new Object();
    private Instant lastFullSweep;

    /**
     * Earliest expiry in the per-e-mail store as of the last full sweep; guarded by fullSweepLock.
     */
    private Instant earliestExpiry;

    LoginAttempts(Clock clock) {
        this(clock, DEFAULT_MAX_ENTRIES);
    }

    @Autowired
    LoginAttempts(
            Clock clock, @Value("${jausi.login-attempts.max-entries:100000}") int maxEntries) {
        this.clock = clock;
        this.maxEntries = maxEntries;
        this.lastSweep = new AtomicReference<>(clock.instant());
    }

    /**
     * Reserves one login attempt.
     *
     * @return 0 if the attempt may proceed (it is now counted), otherwise the seconds until the
     *     next attempt is allowed (at least 1)
     */
    public long tryAcquire(String email, String clientIp) {
        Instant now = clock.instant();
        sweepIfDue(now);
        String clientKey = clientKey(email, clientIp);
        long clientRetry = reserve(perClient, clientKey, MAX_PER_CLIENT, now);
        if (clientRetry > 0) {
            // Not counted against the per-e-mail limit: refused attempts do not use it up.
            return Math.max(clientRetry, remaining(perEmail.get(email), now));
        }
        long emailRetry = reserve(perEmail, email, MAX_PER_EMAIL, now);
        if (emailRetry == FULL) {
            if (sweepFullStore(now)) {
                emailRetry = reserve(perEmail, email, MAX_PER_EMAIL, now);
            }
            if (emailRetry == FULL) {
                emailRetry = untilFirstExpiry(now);
            }
        }
        if (emailRetry > 0) {
            popLast(perClient, clientKey, MAX_PER_CLIENT);
            return emailRetry;
        }
        return 0;
    }

    /** Gives the reservation back after a successful login: the client's failures are forgotten. */
    public void release(String email, String clientIp) {
        perClient.remove(clientKey(email, clientIp));
        popLast(perEmail, email, MAX_PER_EMAIL);
    }

    /**
     * Gives back exactly one reservation (the attempt was not a wrong password, e.g. an outage).
     */
    public void cancel(String email, String clientIp) {
        popLast(perClient, clientKey(email, clientIp), MAX_PER_CLIENT);
        popLast(perEmail, email, MAX_PER_EMAIL);
    }

    /**
     * Reserves one password check for deleting the account.
     *
     * @return 0 if the check may proceed (it is now counted), otherwise the seconds until the next
     *     one is allowed
     */
    public long tryAcquireDeletion(long accountId) {
        Instant now = clock.instant();
        sweepIfDue(now);
        return reserve(perDeletion, Long.toString(accountId), MAX_PER_DELETION, now);
    }

    /** Forgets the account's counter after it has been deleted. */
    public void releaseDeletion(long accountId) {
        perDeletion.remove(Long.toString(accountId));
    }

    /** Gives back one deletion reservation (the attempt was not a wrong password). */
    public void cancelDeletion(long accountId) {
        popLast(perDeletion, Long.toString(accountId), MAX_PER_DELETION);
    }

    private static String clientKey(String email, String clientIp) {
        return email
                + '\n'
                + clientIp.substring(0, Math.min(clientIp.length(), MAX_ADDRESS_LENGTH));
    }

    /** Number of stored throttle entries (for tests). */
    int size() {
        return perClient.size() + perEmail.size() + perDeletion.size();
    }

    /** Forgets all state (for tests). */
    void reset() {
        synchronized (fullSweepLock) {
            lastFullSweep = null;
            earliestExpiry = null;
        }
        perClient.clear();
        perEmail.clear();
        perDeletion.clear();
    }

    private static final long FULL = -1;

    /** Reserves in one map; returns 0, the retry seconds, or {@link #FULL} for an untracked key. */
    private long reserve(ConcurrentHashMap<String, Entry> map, String key, int limit, Instant now) {
        long[] retry = {0};
        map.compute(
                key,
                (k, existing) -> {
                    Entry entry = existing;
                    if (entry == null) {
                        if (map.size() >= maxEntries) {
                            retry[0] = map == perEmail ? FULL : 0; // other maps: simply not tracked
                            return null;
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

    /** Removes only the latest reservation of the key, never earlier failures. */
    private static void popLast(ConcurrentHashMap<String, Entry> map, String key, int limit) {
        map.computeIfPresent(
                key,
                (k, entry) -> {
                    entry.failures.pollLast();
                    if (entry.blockedUntil != null && entry.failures.size() < limit) {
                        entry.blockedUntil = null;
                    }
                    return entry.failures.isEmpty() ? null : entry;
                });
    }

    /**
     * Sweeps the full per-e-mail store, at most once per {@link #FULL_SWEEP_INTERVAL}, and
     * remembers the earliest expiry for the Retry-After value.
     *
     * @return true if it swept now (so that free space may exist), false if a recent sweep is
     *     reused
     */
    private boolean sweepFullStore(Instant now) {
        synchronized (fullSweepLock) {
            if (lastFullSweep != null && now.isBefore(lastFullSweep.plus(FULL_SWEEP_INTERVAL))) {
                return false;
            }
            sweep(perEmail, now);
            Instant first = null;
            for (Entry entry : perEmail.values()) {
                Instant expiry = entry.expiry();
                if (expiry != null && (first == null || expiry.isBefore(first))) {
                    first = expiry;
                }
            }
            earliestExpiry = first;
            lastFullSweep = now;
            return true;
        }
    }

    /** Seconds until the entry that expires first leaves the per-e-mail store (at least 1). */
    private long untilFirstExpiry(Instant now) {
        Instant first;
        synchronized (fullSweepLock) {
            first = earliestExpiry;
        }
        if (first == null) {
            return 1;
        }
        return Math.max(1, (Duration.between(now, first).toMillis() + 999) / 1000);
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
        sweep(perDeletion, now);
    }

    private static void sweep(ConcurrentHashMap<String, Entry> map, Instant now) {
        Instant cutoff = now.minus(WINDOW);
        for (String key : map.keySet()) {
            map.computeIfPresent(
                    key,
                    (k, entry) -> {
                        entry.dropOlderThan(cutoff);
                        boolean unblocked =
                                entry.blockedUntil == null || !now.isBefore(entry.blockedUntil);
                        return unblocked && entry.failures.isEmpty() ? null : entry;
                    });
        }
    }

    /** Only touched inside compute/computeIfPresent of its map, so it needs no lock of its own. */
    private static final class Entry {
        final Deque<Instant> failures = new ArrayDeque<>();
        Instant blockedUntil;

        /** When this entry has no effect any more, or null for an empty one. */
        Instant expiry() {
            Instant last = failures.peekLast();
            if (last == null) {
                return null;
            }
            Instant byWindow = last.plus(WINDOW);
            return blockedUntil != null && blockedUntil.isAfter(byWindow) ? blockedUntil : byWindow;
        }

        void dropOlderThan(Instant cutoff) {
            while (!failures.isEmpty() && failures.peekFirst().isBefore(cutoff)) {
                failures.removeFirst();
            }
        }
    }
}
