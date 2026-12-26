package at.jausi.account;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Serializes account-scoped quotas and writes without exposing the account persistence layer. */
@Service
public class AccountWriteLock {
    private final AccountRepository accounts;

    AccountWriteLock(AccountRepository accounts) {
        this.accounts = accounts;
    }

    /**
     * Lock an authenticated account ID already resolved by the caller. The caller must keep its
     * transaction open through the quota check and write. False means no account can be locked.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean acquire(long accountId) {
        return accountId > 0 && accounts.findByIdForUpdate(accountId).isPresent();
    }
}
