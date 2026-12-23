package at.jausi.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * The account of the current session for all modules. Never take an account from request data
 * (AGENTS.md). Without a valid session the request ends with 401 UNAUTHENTICATED.
 */
@Component
public class CurrentAccount {
    private final AccountRepository accounts;

    @Value("${jausi.identity.enabled:false}")
    private boolean identityEnabled;

    CurrentAccount(AccountRepository accounts) {
        this.accounts = accounts;
    }

    public Account get() {
        Authentication authentication =
                SecurityContextHolder.getContextHolderStrategy().getContext().getAuthentication();
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new AuthenticationCredentialsNotFoundException("No session");
        }
        // The session is bound to the account id: a session of a deleted account stays useless even
        // if someone registers the same e-mail address again.
        if (identityEnabled && authentication.getPrincipal() instanceof LinkedOidcUser user) {
            return accounts.findById(user.accountId())
                    .filter(a -> a.matchesIdentity(user.getIssuer().toString(), user.getSubject()))
                    .orElseThrow(() ->
                            new AuthenticationCredentialsNotFoundException(
                                    "Invalid identity session"));
        }
        if (!(authentication.getPrincipal() instanceof AccountPrincipal principal)) {
            throw new AuthenticationCredentialsNotFoundException("Session without account id");
        }
        Account account =
                accounts.findByEmail(authentication.getName())
                        .orElseThrow(() ->
                                new AuthenticationCredentialsNotFoundException(
                                        "Account no longer exists"));
        if (account.isLinked() || !account.getId().equals(principal.accountId())) {
            throw new AuthenticationCredentialsNotFoundException(
                    "Session belongs to a deleted account");
        }
        return account;
    }

    public long id() {
        return get().getId();
    }
}
