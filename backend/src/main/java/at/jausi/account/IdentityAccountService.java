package at.jausi.account;

import at.jausi.web.Input;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Links identities using stable issuer/subject; email is never a proof of legacy ownership. */
@Service
class IdentityAccountService {
    private final LinkedDeletionStore deletions;
    private final AccountRepository accounts;

    @org.springframework.beans.factory.annotation.Autowired
    IdentityAccountService(AccountRepository accounts, LinkedDeletionStore deletions) {
        this.accounts = accounts;
        this.deletions = deletions;
    }

    IdentityAccountService(AccountRepository accounts) {
        this(accounts, null);
    }

    @Transactional
    Account resolve(
            String issuer, String subject, String rawEmail, boolean verified, Long migrationId) {
        return resolve(issuer, subject, rawEmail, verified, migrationId, null);
    }

    @Transactional
    Account resolve(
            String issuer,
            String subject,
            String rawEmail,
            boolean verified,
            Long migrationId,
            String replacementEmail) {
        String email = Account.normalizeEmail(rawEmail);
        if (!verified
                || email == null
                || email.isBlank()
                || email.length() > 254
                || Input.hasControlOrLineBreak(email)
                || (replacementEmail != null
                        && (migrationId == null || !replacementEmail.equals(email)))
                || issuer == null
                || issuer.length() > 512
                || subject == null
                || subject.isBlank()
                || subject.length() > 255) {
            throw denied();
        }
        if (deletions != null && deletions.isRetired(issuer, subject)) throw denied();
        Account linked = accounts.findByOidcIssuerAndOidcSubject(issuer, subject).orElse(null);
        if (linked != null) {
            // Do not change the business email until offline cache identity is also migrated.
            if (!linked.getEmail().equals(email) || migrationId != null) {
                throw denied();
            }
            return linked;
        }
        if (migrationId != null) {
            Account legacy =
                    accounts.findByIdForUpdate(migrationId)
                            .orElseThrow(IdentityAccountService::denied);
            if (legacy.isLinked()
                    || (replacementEmail == null && !legacy.getEmail().equals(email))
                    || (replacementEmail != null
                            && !legacy.getEmail().equals(email)
                            && accounts.existsByEmail(email))) {
                throw denied();
            }
            if (replacementEmail == null) {
                legacy.linkIdentity(issuer, subject);
            } else {
                legacy.replaceEmailAndLinkIdentity(email, issuer, subject);
            }
            return accounts.saveAndFlush(legacy);
        }
        if (accounts.existsByEmail(email)) {
            throw denied();
        }
        Account account = new Account(email, null);
        account.linkIdentity(issuer, subject);
        return accounts.saveAndFlush(account);
    }

    static OAuth2AuthenticationException denied() {
        return new OAuth2AuthenticationException("identity_not_available");
    }
}
