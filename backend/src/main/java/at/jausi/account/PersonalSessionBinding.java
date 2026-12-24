package at.jausi.account;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;

/** Shared account binding for the local session store, independent of the principal index. */
final class PersonalSessionBinding {
    private PersonalSessionBinding() {}

    static boolean matches(Account account, Session session) {
        if (session == null) return false;
        Object context =
                session.getAttribute(
                        HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
        return context instanceof SecurityContext security
                && matches(account, security.getAuthentication());
    }

    static boolean matches(Account account, Authentication authentication) {
        if (account == null || authentication == null || !authentication.isAuthenticated()) {
            return false;
        }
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
}
