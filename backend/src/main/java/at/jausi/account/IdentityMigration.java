package at.jausi.account;

import java.io.Serializable;
import java.time.Instant;

record IdentityMigration(long accountId, Instant expiresAt, String replacementEmail)
        implements Serializable {
    static final String SESSION_KEY = IdentityMigration.class.getName();

    IdentityMigration(long accountId, Instant expiresAt) {
        this(accountId, expiresAt, null);
    }

    boolean isValidFor(long id) {
        return accountId == id && Instant.now().isBefore(expiresAt);
    }
}
