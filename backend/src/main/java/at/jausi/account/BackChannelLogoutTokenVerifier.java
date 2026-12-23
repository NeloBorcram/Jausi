package at.jausi.account;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.text.ParseException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

/**
 * Verifies session-scoped logout tokens before any session state is changed. The dedicated decoder
 * must be pinned to the configured realm's signing keys and RS256; never select keys from a token.
 * Configure it with a timestamp validator, not the default ordinary-JWT type validator: this
 * verifier checks the logout-token type and all raw required claims. This is not an endpoint or a
 * replay guard. A caller must persist revocation before acknowledging delivery. Subject-only logout
 * is deliberately unsupported until durable account-wide revocation exists.
 *
 * <p>https://openid.net/specs/openid-connect-backchannel-1_0-errata1.html#LogoutTokenValidation
 */
final class BackChannelLogoutTokenVerifier {
    private static final String LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";
    private static final int MAX_TOKEN_LENGTH = 16_384;
    private final NimbusJwtDecoder decoder;
    private final String issuer;
    private final String clientId;
    private final Clock clock;

    BackChannelLogoutTokenVerifier(
            NimbusJwtDecoder decoder, String issuer, String clientId, Clock clock) {
        this.decoder = Objects.requireNonNull(decoder);
        this.issuer = Objects.requireNonNull(issuer);
        this.clientId = Objects.requireNonNull(clientId);
        this.clock = Objects.requireNonNull(clock);
    }

    Jwt verify(String token) {
        if (token == null || token.isBlank() || token.length() > MAX_TOKEN_LENGTH) {
            throw invalidToken();
        }
        try {
            // Verification of the configured signing key precedes use of any token claims.
            Jwt jwt = decoder.decode(token);
            SignedJWT signed = SignedJWT.parse(token);
            JWTClaimsSet claims = signed.getJWTClaimsSet();
            // Inspect the raw signed payload: a decoder may synthesize a missing iat claim.
            Map<String, Object> raw = signed.getPayload().toJSONObject();
            if (!JWSAlgorithm.RS256.equals(signed.getHeader().getAlgorithm())
                    || !validType(signed)
                    || !issuer.equals(raw.get("iss"))
                    || !List.of(clientId).equals(claims.getAudience())
                    || raw.containsKey("nonce")
                    || !validIdentifier(raw.get("jti"))
                    || !validIdentifier(raw.get("sid"))
                    || (raw.containsKey("sub") && !validIdentifier(raw.get("sub")))
                    || !(raw.get("events") instanceof Map<?, ?> events)
                    || !(events.get(LOGOUT_EVENT) instanceof Map<?, ?>)
                    || !validTime(claims, raw, clock.instant())) {
                throw invalidToken();
            }
            return jwt;
        } catch (ParseException | RuntimeException invalid) {
            // Do not leak signed token contents through decoder/parser diagnostics.
            throw invalidToken();
        }
    }

    private static boolean validType(SignedJWT token) {
        var type = token.getHeader().getType();
        return type == null
                || "JWT".equals(type.toString())
                || "logout+jwt".equals(type.toString());
    }

    private static boolean validIdentifier(Object value) {
        return value instanceof String text
                && !text.isBlank()
                && text.length() <= 255
                && text.chars().noneMatch(Character::isISOControl);
    }

    private static boolean validTime(JWTClaimsSet claims, Map<String, Object> raw, Instant now) {
        if (claims.getIssueTime() == null || claims.getExpirationTime() == null) {
            return false;
        }
        Instant issuedAt = claims.getIssueTime().toInstant();
        Instant expiresAt = claims.getExpirationTime().toInstant();
        return !issuedAt.isBefore(now.minusSeconds(300))
                && !issuedAt.isAfter(now.plusSeconds(30))
                && expiresAt.isAfter(now)
                && expiresAt.isAfter(issuedAt)
                && (!raw.containsKey("nbf")
                        || (claims.getNotBeforeTime() != null
                                && !claims.getNotBeforeTime().toInstant().isAfter(now)));
    }

    private static JwtException invalidToken() {
        return new JwtException("Invalid logout token");
    }
}
