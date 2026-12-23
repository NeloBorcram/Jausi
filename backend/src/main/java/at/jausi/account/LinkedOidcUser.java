package at.jausi.account;

import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

/** A validated OIDC principal bound to the immutable application account ID. */
public final class LinkedOidcUser extends DefaultOidcUser {
    private static final long serialVersionUID = 1L;
    private final long accountId;

    LinkedOidcUser(OidcUser user, long accountId) {
        super(user.getAuthorities(), user.getIdToken(), user.getUserInfo());
        this.accountId = accountId;
    }

    public long accountId() {
        return accountId;
    }
}
