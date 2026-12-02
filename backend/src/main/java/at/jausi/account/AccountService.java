package at.jausi.account;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Registration and deletion of accounts (US-23, US-26). */
@Service
class AccountService {
    private final AccountRepository accounts;
    private final PasswordEncoder passwordEncoder;
    private final FindByIndexNameSessionRepository<? extends Session> sessions;

    AccountService(AccountRepository accounts, PasswordEncoder passwordEncoder,
            FindByIndexNameSessionRepository<? extends Session> sessions) {
        this.accounts = accounts;
        this.passwordEncoder = passwordEncoder;
        this.sessions = sessions;
    }

    /** Creates an account; the e-mail must already be normalized and validated. */
    @Transactional
    Account register(String email, String password) {
        if (accounts.existsByEmail(email)) {
            throw new EmailAlreadyRegisteredException();
        }
        return accounts.save(new Account(email, passwordEncoder.encode(password)));
    }

    /**
     * Deletes the account after checking the password. Pantry items and recipes go by database
     * cascade (docs/datenmodell.md); all sessions of the account are removed by principal name.
     */
    @Transactional
    void delete(Account account, String password) {
        if (!passwordEncoder.matches(password, account.getPasswordHash())) {
            throw new WrongPasswordException();
        }
        accounts.delete(account);
        accounts.flush();
        sessions.findByPrincipalName(account.getEmail()).keySet().forEach(sessions::deleteById);
    }

    /** The e-mail address belongs to an existing account. */
    static final class EmailAlreadyRegisteredException extends RuntimeException {
        EmailAlreadyRegisteredException() {
            super("E-mail address already registered.");
        }
    }

    /** The password confirmation does not match the account. */
    static final class WrongPasswordException extends RuntimeException {
        WrongPasswordException() {
            super("Password confirmation does not match.");
        }
    }
}
