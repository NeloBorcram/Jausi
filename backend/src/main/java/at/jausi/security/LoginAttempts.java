package at.jausi.security;

import java.time.Clock;
import org.springframework.stereotype.Component;

/**
 * Counts failed logins per normalized e-mail and client IP (OWASP ASVS 6.3.1, issue #34):
 * five failures within 15 minutes block further attempts for 15 minutes.
 * Red-phase stub: the logic is not implemented yet.
 */
@Component
public class LoginAttempts {
    private final Clock clock;

    LoginAttempts(Clock clock) {
        this.clock = clock;
    }

    /** True if further logins for this e-mail from this client are currently refused. */
    public boolean isBlocked(String email, String clientIp) {
        throw new UnsupportedOperationException("not implemented");
    }

    /** Seconds until the next attempt is allowed (Retry-After), at least 1 while blocked. */
    public long retryAfterSeconds(String email, String clientIp) {
        throw new UnsupportedOperationException("not implemented");
    }

    /** Records one failed login (known and unknown e-mail alike). */
    public void recordFailure(String email, String clientIp) {
        throw new UnsupportedOperationException("not implemented");
    }

    /** Clears the counter after a successful login. */
    public void recordSuccess(String email, String clientIp) {
        throw new UnsupportedOperationException("not implemented");
    }

    /** Forgets all state (for tests). */
    void reset() {
        throw new UnsupportedOperationException("not implemented");
    }
}
