package at.jausi.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Limits registrations (POST /api/account, ADR-0007): at most {@code
 * jausi.registration-limit.per-client} per client address and {@code
 * jausi.registration-limit.total} in total within 15 minutes.
 *
 * <p>Runs as an interceptor before the request body is read and validated, so invalid requests
 * count as well. A refused request is answered 429 TOO_MANY_ATTEMPTS with Retry-After and is not
 * counted. The client address is taken like for the login lock ({@link
 * HttpServletRequest#getRemoteAddr()}).
 *
 * <p>State is in memory (single instance). The per-client map holds at most {@code
 * jausi.registration-limit.max-entries} addresses; when it is full, only the total limit applies to
 * new addresses. Each entry holds at most as many timestamps as its limit.
 */
@Component
public class RegistrationLimit implements HandlerInterceptor {
    static final Duration WINDOW = Duration.ofMinutes(15);
    private static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);

    /** Longest textual form of an IP address. */
    private static final int MAX_ADDRESS_LENGTH = 45;

    private static final byte[] BODY =
            "{\"error\":{\"code\":\"TOO_MANY_ATTEMPTS\",\"message\":\"Too many attempts.\"}}"
                    .getBytes(StandardCharsets.UTF_8);

    private final Clock clock;
    private final int perClientLimit;
    private final int totalLimit;
    private final int maxEntries;

    /** Guarded by {@code this}. */
    private final Map<String, Deque<Instant>> perClient = new HashMap<>();

    private final Deque<Instant> total = new ArrayDeque<>();
    private Instant lastSweep;

    RegistrationLimit(
            Clock clock,
            @Value("${jausi.registration-limit.per-client:5}") int perClientLimit,
            @Value("${jausi.registration-limit.total:50}") int totalLimit,
            @Value("${jausi.registration-limit.max-entries:100000}") int maxEntries) {
        this.clock = clock;
        this.perClientLimit = perClientLimit;
        this.totalLimit = totalLimit;
        this.maxEntries = maxEntries;
        this.lastSweep = clock.instant();
    }

    @Override
    public boolean preHandle(
            HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        if (!"POST".equals(request.getMethod())) {
            return true;
        }
        long retryAfter = tryAcquire(request.getRemoteAddr());
        if (retryAfter == 0) {
            return true;
        }
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", Long.toString(retryAfter));
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getOutputStream().write(BODY);
        return false;
    }

    /**
     * Reserves one registration.
     *
     * @return 0 if it may proceed (it is now counted), otherwise the seconds until the next one is
     *     allowed (at least 1)
     */
    synchronized long tryAcquire(String clientAddress) {
        Instant now = clock.instant();
        Instant cutoff = now.minus(WINDOW);
        sweepIfDue(now, cutoff);
        String key =
                clientAddress == null
                        ? ""
                        : clientAddress.substring(
                                0, Math.min(clientAddress.length(), MAX_ADDRESS_LENGTH));
        Deque<Instant> client = perClient.get(key);
        if (client != null) {
            dropOlderThan(client, cutoff);
        }
        dropOlderThan(total, cutoff);
        long retry = 0;
        if (client != null && client.size() >= perClientLimit) {
            retry = secondsUntilFree(client, now);
        }
        if (total.size() >= totalLimit) {
            retry = Math.max(retry, secondsUntilFree(total, now));
        }
        if (retry > 0) {
            return retry;
        }
        if (client == null && perClient.size() < maxEntries) {
            client = new ArrayDeque<>();
            perClient.put(key, client);
        }
        if (client != null) {
            client.addLast(now);
        }
        total.addLast(now);
        return 0;
    }

    /** Number of tracked client addresses (for tests). */
    synchronized int size() {
        return perClient.size();
    }

    private static long secondsUntilFree(Deque<Instant> times, Instant now) {
        Instant free = times.peekFirst().plus(WINDOW);
        return Math.max(1, (Duration.between(now, free).toMillis() + 999) / 1000);
    }

    private void sweepIfDue(Instant now, Instant cutoff) {
        if (now.isBefore(lastSweep.plus(SWEEP_INTERVAL))) {
            return;
        }
        lastSweep = now;
        Iterator<Deque<Instant>> entries = perClient.values().iterator();
        while (entries.hasNext()) {
            Deque<Instant> times = entries.next();
            dropOlderThan(times, cutoff);
            if (times.isEmpty()) {
                entries.remove();
            }
        }
    }

    private static void dropOlderThan(Deque<Instant> times, Instant cutoff) {
        while (!times.isEmpty() && times.peekFirst().isBefore(cutoff)) {
            times.removeFirst();
        }
    }
}
