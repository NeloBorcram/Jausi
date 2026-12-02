package at.jausi.account;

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

    CurrentAccount(AccountRepository accounts) {
        this.accounts = accounts;
    }

    public Account get() {
        Authentication authentication = SecurityContextHolder.getContextHolderStrategy().getContext()
            .getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new AuthenticationCredentialsNotFoundException("No session");
        }
        return accounts.findByEmail(authentication.getName())
            .orElseThrow(() -> new AuthenticationCredentialsNotFoundException("Account no longer exists"));
    }

    public long id() {
        return get().getId();
    }
}
