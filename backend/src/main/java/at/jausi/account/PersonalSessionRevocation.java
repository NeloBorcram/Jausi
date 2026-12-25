package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;

/**
 * App-local revocation behind an explicit protected-staging gate. A count covers confirmed absent
 * records in this snapshot, not concurrent or provider sessions. Activation requires verification
 * of concurrent requests and session recreation. The service never performs an Identity Provider
 * action.
 */
final class PersonalSessionRevocation {
    private static final int MAX_OTHER_SESSIONS = 100;
    private final FindByIndexNameSessionRepository<? extends Session> sessions;

    PersonalSessionRevocation(FindByIndexNameSessionRepository<? extends Session> sessions) {
        this.sessions = Objects.requireNonNull(sessions);
    }

    int revokeOthers(Account account, HttpServletRequest request) {
        try {
            var authentication = SecurityContextHolder.getContext().getAuthentication();
            if (!PersonalSessionBinding.matches(account, authentication)) throw unavailable();
            var httpSession = request.getSession(false);
            if (httpSession == null || httpSession.getId().isBlank()) throw unavailable();
            String currentId = httpSession.getId();
            requireCurrent(account, currentId);

            // Never authorize from index membership; every record is bound to the account.
            String name = authentication.getName();
            if (name == null || name.isBlank()) throw unavailable();
            var indexed = sessions.findByPrincipalName(name);
            if (indexed == null || indexed.size() > MAX_OTHER_SESSIONS + 1) throw unavailable();

            List<String> candidates = new ArrayList<>();
            for (var entry : indexed.entrySet()) {
                Session stored = entry.getValue();
                String id = entry.getKey();
                if (stored == null || id == null || id.isBlank() || !id.equals(stored.getId())) {
                    throw unavailable();
                }
                if (!id.equals(currentId)
                        && !stored.isExpired()
                        && PersonalSessionBinding.matches(account, stored)) {
                    candidates.add(id);
                }
            }

            if (candidates.size() > MAX_OTHER_SESSIONS) throw unavailable();

            int confirmed = 0;
            for (String id : candidates) {
                // Check the current binding again and never delete based on a stale indexed row.
                requireCurrent(account, currentId);
                Session fresh = sessions.findById(id);
                if (fresh == null) continue;
                if (!id.equals(fresh.getId()) || !PersonalSessionBinding.matches(account, fresh)) {
                    throw unavailable();
                }
                if (fresh.isExpired()) continue;
                sessions.deleteById(id);
                if (sessions.findById(id) != null) throw unavailable();
                confirmed++;
            }
            return confirmed;
        } catch (RuntimeException failed) {
            // No identifiers or repository details; partial or uncertain deletion is not success.
            throw unavailable();
        }
    }

    private void requireCurrent(Account account, String id) {
        Session stored = sessions.findById(id);
        if (stored == null
                || !id.equals(stored.getId())
                || stored.isExpired()
                || !PersonalSessionBinding.matches(account, stored)) {
            throw unavailable();
        }
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Local session revocation not confirmed");
    }
}
