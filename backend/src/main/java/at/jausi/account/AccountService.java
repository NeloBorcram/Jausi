package at.jausi.account;

import at.jausi.web.Input;
import org.springframework.dao.DataIntegrityViolationException;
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

    AccountService(
            AccountRepository accounts,
            PasswordEncoder passwordEncoder,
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
        try {
            return accounts.saveAndFlush(new Account(email, passwordEncoder.encode(password)));
        } catch (DataIntegrityViolationException exception) {
            // Concurrent registration of the same e-mail: only the unique key means "already
            // registered".
            if (Input.violatesConstraint(exception, "account_email_uk")) {
                throw new EmailAlreadyRegisteredException();
            }
            throw exception;
        }
    }

    /**
     * Deletes the account after checking the password. Pantry items and recipes go by database
     * cascade (docs/datenmodell.md). The sessions are removed separately by {@link #endSessions},
     * after this transaction has committed, so that no second connection is needed while it is
     * open. Concurrent deletions wait for the row lock; an account that is already gone counts as
     * deleted.
     */
    @Transactional
    void delete(Account account, String password) {
        accounts.findByIdForUpdate(account.getId())
                .ifPresent(locked -> {
                    if (locked.isLinked()
                            || !passwordEncoder.matches(password, locked.getPasswordHash())) {
                        throw new WrongPasswordException();
                    }
                    accounts.delete(locked);
                });
    }

    /** Sets the avatar of the account (null = initial); the code must already be validated. */
    @Transactional
    Account chooseAvatar(Long accountId, String avatar) {
        Account account = accounts.findByIdForUpdate(accountId).orElseThrow();
        account.setAvatar(avatar);
        return accounts.saveAndFlush(account);
    }

    /** Removes all sessions of the principal (the account's e-mail). */
    void endSessions(String email) {
        sessions.findByPrincipalName(email).keySet().forEach(sessions::deleteById);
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
