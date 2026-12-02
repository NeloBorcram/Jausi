package at.jausi.account;

import at.jausi.config.ApiException;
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
            throw ApiException.conflict("E-mail address already registered.");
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
            throw ApiException.validation("password", "WRONG_PASSWORD");
        }
        accounts.delete(account);
        accounts.flush();
        sessions.findByPrincipalName(account.getEmail()).keySet().forEach(sessions::deleteById);
    }
}
