package at.jausi.account;

import jakarta.servlet.http.HttpSession;

import org.springframework.security.oauth2.core.oidc.user.OidcUser;

import java.io.Serializable;
import java.time.Instant;

/** One-use session-bound intent. OIDC validation is performed by Spring before these checks. */
public final class AccountDeletionReauthentication {
    static final String KEY = AccountDeletionReauthentication.class.getName();

    private AccountDeletionReauthentication() {}

    record Intent(
            long id, String issuer, String subject, Instant started, String previousTokenDigest)
            implements Serializable {
        Intent(long id, String issuer, String subject, Instant started) {
            this(id, issuer, subject, started, digest("previous-token"));
        }

        boolean matches(OidcUser user) {
            return issuer.equals(user.getIssuer().toString()) && subject.equals(user.getSubject());
        }

        @Override
        public String toString() {
            return "DeletionIntent[redacted]";
        }
    }

    static void begin(HttpSession session, Account account, OidcUser user, Instant now) {
        session.setAttribute(
                KEY,
                new Intent(
                        account.getId(),
                        account.getOidcIssuer(),
                        account.getOidcSubject(),
                        now,
                        digest(user.getIdToken().getTokenValue())));
    }

    static boolean consume(HttpSession session, long id, OidcUser user, Instant now) {
        boolean result = ready(session, id, user, now);
        if (session != null) session.removeAttribute(KEY);
        return result;
    }

    static boolean ready(HttpSession session, long id, OidcUser user, Instant now) {
        if (session == null) return false;
        Object marker = session.getAttribute(KEY);
        try {
            if (!(marker instanceof Intent intent)
                    || intent.id() != id
                    || !intent.matches(user)
                    || now.isBefore(intent.started())
                    || now.isAfter(intent.started().plusSeconds(300))) return false;
            Object claim = user.getIdToken().getClaims().get("auth_time");
            Instant authenticated =
                    claim instanceof Instant time
                            ? time
                            : claim instanceof Long || claim instanceof Integer
                                    ? Instant.ofEpochSecond(((Number) claim).longValue())
                                    : null;
            return !intent.previousTokenDigest().equals(digest(user.getIdToken().getTokenValue()))
                    && authenticated != null
                    && !authenticated.isBefore(intent.started().minusSeconds(1))
                    && !authenticated.isAfter(now)
                    && user.getIdToken().getIssuedAt() != null
                    && !user.getIdToken().getIssuedAt().isBefore(intent.started().minusSeconds(1))
                    && user.getIdToken().getExpiresAt().isAfter(now);
        } catch (RuntimeException invalid) {
            return false;
        }
    }

    private static String digest(String value) {
        try {
            return java.util.HexFormat.of()
                    .formatHex(
                            java.security.MessageDigest.getInstance("SHA-256")
                                    .digest(
                                            value.getBytes(
                                                    java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    static void validateCallback(HttpSession session, OidcUser user) {
        if (session != null
                && session.getAttribute(KEY) instanceof Intent intent
                && !intent.matches(user)) throw IdentityAccountService.denied();
    }

    public static String successPath(HttpSession session) {
        if (session != null && session.getAttribute(KEY) instanceof Intent) return "/account";
        return RecipeOAuthAccess.hasPending(session) ? "/recipes/oauth-consent" : "/";
    }
}
