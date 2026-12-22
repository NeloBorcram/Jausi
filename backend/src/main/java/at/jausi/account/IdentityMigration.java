package at.jausi.account;

import java.io.Serializable;
import java.time.Instant;

record IdentityMigration(long accountId, Instant expiresAt) implements Serializable {
    static final String SESSION_KEY = IdentityMigration.class.getName();

    boolean isValidFor(long id) {
        return accountId == id && Instant.now().isBefore(expiresAt);
    }
}
