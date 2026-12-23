package at.jausi.account;

import jakarta.servlet.http.HttpSession;
import java.io.Serializable;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.Authentication;

/**
 * Fresh, single-use legacy password evidence. Session copies cannot replay the nonce: the issuing
 * app consumes it atomically. Restart, capacity exhaustion or another replica fails closed; a new
 * password login is required.
 */
record LegacyPasswordProof(long accountId, Instant expiresAt, UUID nonce) implements Serializable {
    static final String SESSION_KEY = LegacyPasswordProof.class.getName();
    private static final int MAX_PENDING = 4096;
    private static final Map<UUID, Instant> LIVE = new HashMap<>();

    LegacyPasswordProof(long accountId, Instant expiresAt) {
        this(accountId, expiresAt, UUID.randomUUID());
        synchronized (LIVE) {
            Instant now = Instant.now();
            LIVE.values().removeIf(expiry -> !now.isBefore(expiry));
            if (LIVE.size() < MAX_PENDING && now.isBefore(expiresAt)) {
                LIVE.put(nonce, expiresAt);
            }
        }
    }

    static void issue(HttpSession session, Account account, Authentication authentication) {
        if (!account.isLinked()
                && authentication != null
                && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof AccountPrincipal principal
                && account.getId().equals(principal.accountId())) {
            session.setAttribute(
                    SESSION_KEY,
                    new LegacyPasswordProof(account.getId(), Instant.now().plusSeconds(120)));
        }
    }

    boolean isValidFor(long id) {
        return accountId == id && Instant.now().isBefore(expiresAt);
    }

    boolean consumeFor(long id) {
        synchronized (LIVE) {
            Instant issued = LIVE.remove(nonce);
            return isValidFor(id) && expiresAt.equals(issued);
        }
    }

    static void clear(HttpSession session) {
        if (session == null) return;
        Object previous = session.getAttribute(SESSION_KEY);
        session.removeAttribute(SESSION_KEY);
        if (previous instanceof LegacyPasswordProof proof) {
            synchronized (LIVE) {
                LIVE.remove(proof.nonce());
            }
        }
    }
}
