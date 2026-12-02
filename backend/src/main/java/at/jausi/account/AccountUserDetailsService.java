package at.jausi.account;

import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

/** Lets Spring Security load accounts; the user name is the normalized e-mail address. */
@Service
class AccountUserDetailsService implements UserDetailsService {
    private final AccountRepository accounts;

    AccountUserDetailsService(AccountRepository accounts) {
        this.accounts = accounts;
    }

    @Override
    public UserDetails loadUserByUsername(String email) {
        Account account = accounts.findByEmail(Account.normalizeEmail(email))
            .orElseThrow(() -> new UsernameNotFoundException("Unknown account"));
        return User.withUsername(account.getEmail()).password(account.getPasswordHash()).build();
    }
}
