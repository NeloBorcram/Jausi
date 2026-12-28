package at.jausi.shopping;

import at.jausi.web.ApiException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;

/** A capability is independent of every account session and has no recoverable persisted secret. */
final class ShoppingGuestToken {
    private static final SecureRandom RANDOM = new SecureRandom();

    private ShoppingGuestToken() {}

    static Issued issue(Instant now) {
        return issue(now, null);
    }

    static Issued issue(Instant now, Integer hours) {
        int duration = hours == null ? 72 : hours;
        if (duration != 72 && duration != 168 && duration != 720)
            throw ApiException.validation("validForHours", "INVALID");
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        return new Issued(token, hash(token), now.plus(Duration.ofHours(duration)));
    }

    static String hashHeader(String token) {
        if (token == null || token.length() != 43 || !token.matches("[A-Za-z0-9_-]{43}")) {
            throw unavailable();
        }
        return hash(token);
    }

    private static String hash(String secret) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(secret.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 unavailable", impossible);
        }
    }

    private static ApiException unavailable() {
        return ApiException.notFound("Shopping guest link not found.");
    }

    record Issued(String secret, String hash, Instant expiresAt) {
        @Override
        public String toString() {
            return "Issued guest capability (secret redacted)";
        }
    }
}
