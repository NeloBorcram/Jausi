package at.jausi.account;

import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.Map;

/** Checks recent local OTP proof from the validated ID token, never from UserInfo. */
@Component
class PrivilegedAuthentication {
    private static final Duration MAX_AGE = Duration.ofMinutes(5);
    private final Clock clock;

    PrivilegedAuthentication() {
        this(Clock.systemUTC());
    }

    PrivilegedAuthentication(Clock clock) {
        this.clock = clock;
    }

    boolean isFreshMfa(OidcUser user) {
        try {
            Map<String, Object> claims = user.getIdToken().getClaims();
            if (!"2".equals(claims.get("acr"))
                    || !(claims.get("amr") instanceof Collection<?> methods)
                    || !methods.stream().allMatch(String.class::isInstance)
                    || !methods.contains("otp")) {
                return false;
            }
            Object value = claims.get("auth_time");
            Instant authenticatedAt;
            if (value instanceof Instant instant && instant.getNano() == 0) {
                authenticatedAt = instant;
            } else if (value instanceof Integer || value instanceof Long) {
                authenticatedAt = Instant.ofEpochSecond(((Number) value).longValue());
            } else {
                return false;
            }
            Instant now = clock.instant();
            return !authenticatedAt.isAfter(now)
                    && Duration.between(authenticatedAt, now).compareTo(MAX_AGE) <= 0
                    && user.getIdToken().getExpiresAt().isAfter(now);
        } catch (RuntimeException invalidClaim) {
            return false;
        }
    }
}
