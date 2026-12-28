package at.jausi.account;

import jakarta.servlet.http.HttpSession;
import org.springframework.session.Session;

/** Server-owned restriction persisted in the existing authenticated session. */
final class NormalView {
    private static final String ATTRIBUTE = NormalView.class.getName() + ".account";

    boolean enabled(HttpSession session, long accountId) {
        // Any unexpected marker suppresses privilege. Only a trusted matching account can clear it.
        return session != null && session.getAttribute(ATTRIBUTE) != null;
    }

    /** The external capability path checks the issuing stored session, not a request cookie. */
    boolean enabled(Session session) {
        return session != null && session.getAttribute(ATTRIBUTE) != null;
    }

    void enable(HttpSession session, long accountId) {
        if (accountId <= 0) throw new IllegalArgumentException("Invalid account");
        if (session.getAttribute(ATTRIBUTE) == null) {
            session.setAttribute(ATTRIBUTE, Long.valueOf(accountId));
        }
    }

    boolean owned(HttpSession session, long accountId) {
        return session != null && Long.valueOf(accountId).equals(session.getAttribute(ATTRIBUTE));
    }

    void disable(HttpSession session, long accountId) {
        if (owned(session, accountId)) {
            session.removeAttribute(ATTRIBUTE);
        }
    }
}
