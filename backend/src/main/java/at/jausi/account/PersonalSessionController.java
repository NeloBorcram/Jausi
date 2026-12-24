package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** The local application session store only; never infer identity-provider session activity. */
@RestController
class PersonalSessionController {
    private static final int LIMIT = 25;
    private final CurrentAccount current;
    private final FindByIndexNameSessionRepository<? extends Session> sessions;

    PersonalSessionController(
            CurrentAccount current, FindByIndexNameSessionRepository<? extends Session> sessions) {
        this.current = current;
        this.sessions = sessions;
    }

    @GetMapping("/api/account/sessions")
    ResponseEntity<Overview> overview(HttpServletRequest request) {
        Account account = current.get();
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!bound(account, authentication)) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        var httpSession = request.getSession(false);
        String currentId = httpSession == null ? null : httpSession.getId();
        // The principal index is only an optimization: another user or stale account can share
        // an index key, so all stored security contexts are checked against the current account.
        var stored = sessions.findByPrincipalName(authentication.getName());
        var eligible =
                stored.values().stream()
                        .filter(session -> !session.isExpired())
                        .filter(session -> {
                            Object context =
                                    session.getAttribute(
                                            HttpSessionSecurityContextRepository
                                                    .SPRING_SECURITY_CONTEXT_KEY);
                            return context instanceof SecurityContext security
                                    && bound(account, security.getAuthentication());
                        })
                        .map(session ->
                                new Summary(
                                        Objects.equals(currentId, session.getId()),
                                        session.getLastAccessedTime()))
                        .sorted(
                                Comparator.comparing(Summary::current)
                                        .reversed()
                                        .thenComparing(
                                                Summary::lastActiveAt, Comparator.reverseOrder()))
                        .limit(LIMIT + 1L)
                        .toList();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(
                        new Overview(
                                eligible.stream().limit(LIMIT).toList(), eligible.size() > LIMIT));
    }

    private static boolean bound(Account account, Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) return false;
        Object principal = authentication.getPrincipal();
        if (account.isLinked()) {
            return principal instanceof LinkedOidcUser user
                    && account.getId() == user.accountId()
                    && user.getIssuer() != null
                    && account.matchesIdentity(user.getIssuer().toString(), user.getSubject());
        }
        return principal instanceof AccountPrincipal legacy
                && account.getId() == legacy.accountId()
                && account.getEmail().equals(legacy.getUsername());
    }

    record Summary(boolean current, Instant lastActiveAt) {}

    record Overview(List<Summary> sessions, boolean truncated) {}
}
