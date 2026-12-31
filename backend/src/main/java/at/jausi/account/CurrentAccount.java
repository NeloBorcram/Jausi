package at.jausi.account;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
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
    private final LinkedDeletionStore deletions;
    private final AccountRepository accounts;
    private final IdentitySessionStatus sessionStatus;
    private final AdminActionLedgerRepository adminActions;

    @Value("${jausi.identity.enabled:false}")
    private boolean identityEnabled;

    @Value(
            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
    private boolean strictSessionValidation;

    @Autowired
    CurrentAccount(
            AccountRepository accounts,
            IdentitySessionStatus sessionStatus,
            AdminActionLedgerRepository adminActions,
            LinkedDeletionStore deletions) {
        this.deletions = deletions;
        this.accounts = accounts;
        this.sessionStatus = sessionStatus;
        this.adminActions = adminActions;
    }

    CurrentAccount(
            AccountRepository accounts,
            IdentitySessionStatus sessionStatus,
            AdminActionLedgerRepository adminActions) {
        this(accounts, sessionStatus, adminActions, null);
    }

    CurrentAccount(AccountRepository accounts) {
        this(accounts, new FailClosedIdentitySessionStatus(), null);
    }

    @PostConstruct
    void validateConfiguration() {
        if (strictSessionValidation
                && (sessionStatus instanceof FailClosedIdentitySessionStatus
                        || adminActions == null)) {
            throw new IllegalStateException(
                    "Strict identity session validation requires an authoritative source.");
        }
    }

    public Account get() {
        Authentication authentication =
                SecurityContextHolder.getContextHolderStrategy().getContext().getAuthentication();
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new AuthenticationCredentialsNotFoundException("No session");
        }
        if (identityEnabled
                && strictSessionValidation
                && authentication.getPrincipal()
                        instanceof PersonalAccessTokenService.Principal token) {
            // The stateless token filter has checked scope, current identity and revocation.
            Account linked =
                    accounts.findById(token.accountId())
                            .filter(Account::isLinked)
                            .orElseThrow(() ->
                                    new AuthenticationCredentialsNotFoundException(
                                            "Invalid token account"));
            if ((deletions != null && deletions.isPending(linked.getId()))
                    || !noPendingAccessChange(linked.getId())) {
                throw new AuthenticationCredentialsNotFoundException("Invalid token account");
            }
            return linked;
        }
        // The session is bound to the account id: a session of a deleted account stays useless even
        // if someone registers the same e-mail address again.
        if (identityEnabled && authentication.getPrincipal() instanceof LinkedOidcUser user) {
            Account linked =
                    accounts.findById(user.accountId())
                            .filter(a ->
                                    a.matchesIdentity(
                                            user.getIssuer().toString(), user.getSubject()))
                            .orElseThrow(() ->
                                    new AuthenticationCredentialsNotFoundException(
                                            "Invalid identity session"));
            if (deletions != null && deletions.isPending(linked.getId()))
                throw new AuthenticationCredentialsNotFoundException("Account deletion pending");
            if (strictSessionValidation
                    && (!activeIdentitySession(user) || !noPendingAccessChange(linked.getId()))) {
                throw new AuthenticationCredentialsNotFoundException("Invalid identity session");
            }
            return linked;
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

    private boolean activeIdentitySession(LinkedOidcUser user) {
        try {
            // Only the validated ID token can identify the IdP session, never UserInfo.
            Object sid = user.getIdToken().getClaims().get("sid");
            return sid instanceof String sessionId
                    && !sessionId.isBlank()
                    && sessionId.length() <= 255
                    && sessionId.chars().noneMatch(Character::isISOControl)
                    && sessionStatus.isActive(user);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    private boolean noPendingAccessChange(long accountId) {
        try {
            // A missing or failed primary-database response cannot authorize an identity session.
            return Boolean.FALSE.equals(adminActions.hasPendingAccessChange(accountId));
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    public long id() {
        return get().getId();
    }
}
