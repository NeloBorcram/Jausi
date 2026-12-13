package at.jausi.account;

import java.util.Collection;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.User;

/**
 * Principal stored in the session: the e-mail as user name plus the id of the account it was issued
 * for.
 */
final class AccountPrincipal extends User {
    private static final long serialVersionUID = 1L;

    private final long accountId;

    AccountPrincipal(
            long accountId,
            String email,
            String passwordHash,
            Collection<? extends GrantedAuthority> authorities) {
        super(email, passwordHash, authorities);
        this.accountId = accountId;
    }

    long accountId() {
        return accountId;
    }
}
