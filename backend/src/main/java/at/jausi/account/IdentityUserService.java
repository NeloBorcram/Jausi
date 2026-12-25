package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;

/** Called by Spring only after the OIDC response and ID token have been validated. */
@Service
@ConditionalOnProperty(name = "jausi.identity.enabled", havingValue = "true")
public class IdentityUserService implements OAuth2UserService<OidcUserRequest, OidcUser> {
    private final OidcUserService delegate = new OidcUserService();
    private final IdentityAccountService accounts;
    private final HttpServletRequest request;

    IdentityUserService(IdentityAccountService accounts, HttpServletRequest request) {
        this.accounts = accounts;
        this.request = request;
    }

    @Override
    public OidcUser loadUser(OidcUserRequest userRequest) {
        IdentityMigration migration = consumeMigration();
        OidcUser user = delegate.loadUser(userRequest);
        AccountDeletionReauthentication.validateCallback(request.getSession(false), user);
        try {
            Account account =
                    accounts.resolve(
                            user.getIssuer().toString(),
                            user.getSubject(),
                            user.getEmail(),
                            Boolean.TRUE.equals(user.getEmailVerified()),
                            migration == null ? null : migration.accountId(),
                            migration == null ? null : migration.replacementEmail());
            return new LinkedOidcUser(user, account.getId());
        } catch (DataIntegrityViolationException exception) {
            // A concurrent first login or a colliding email must fail closed; retry the login.
            throw IdentityAccountService.denied();
        }
    }

    private IdentityMigration consumeMigration() {
        HttpSession session = request.getSession(false);
        if (session == null) return null;
        Object marker = session.getAttribute(IdentityMigration.SESSION_KEY);
        session.removeAttribute(IdentityMigration.SESSION_KEY);
        if (marker == null) return null;
        Authentication current = SecurityContextHolder.getContext().getAuthentication();
        if (marker instanceof IdentityMigration migration
                && current != null
                && current.isAuthenticated()
                && current.getPrincipal() instanceof AccountPrincipal principal
                && migration.isValidFor(principal.accountId())) {
            return migration;
        }
        throw IdentityAccountService.denied();
    }
}
