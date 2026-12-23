package at.jausi.account;

import java.util.Objects;
import java.util.Optional;

/**
 * Dormant ordering policy for a coordinated identity deletion. It is not an endpoint or a Spring
 * bean. The caller must provide a trusted, freshly authenticated and explicitly confirmed account
 * binding. No concrete persistence or identity operation is registered.
 */
final class LinkedAccountDeletion {
    record Target(long accountId, String issuer, String subject) {}

    enum Result {
        NOT_FOUND_OR_UNAVAILABLE,
        PENDING,
        COMPLETE
    }

    interface Store {
        /**
         * Rechecks the exact binding, persists the pending deletion and blocks all account activity
         * in a transaction committed before returning. An existing pending request may be returned
         * for a trusted retry. An empty result means no deletion may be attempted.
         */
        Optional<Target> begin(long accountId, String issuer, String subject);

        /**
         * Rechecks the pending target and completes local cascade deletion and replay protection in
         * one committed transaction. Failures must throw, not report completion.
         */
        void complete(Target target);
    }

    interface IdentityRemoval {
        /**
         * Removes only the named identity from the configured realm. True means its absence was
         * confirmed authoritatively, not merely that the removal request was accepted. This
         * operation must be idempotent and safe to retry after an ambiguous response.
         */
        boolean removeAndConfirmAbsent(Target target);
    }

    private final Store store;
    private final IdentityRemoval removal;

    LinkedAccountDeletion(Store store, IdentityRemoval removal) {
        this.store = Objects.requireNonNull(store);
        this.removal = Objects.requireNonNull(removal);
    }

    Result process(long accountId, String issuer, String subject) {
        if (accountId <= 0 || !validIdentifier(issuer, 512) || !validIdentifier(subject, 255)) {
            return Result.NOT_FOUND_OR_UNAVAILABLE;
        }
        Target expected = new Target(accountId, issuer, subject);
        Optional<Target> pending = store.begin(accountId, issuer, subject);
        if (pending.isEmpty() || !expected.equals(pending.get())) {
            return Result.NOT_FOUND_OR_UNAVAILABLE;
        }
        try {
            if (!removal.removeAndConfirmAbsent(expected)) {
                return Result.PENDING;
            }
        } catch (RuntimeException unavailable) {
            // The committed request must remain pending when the external outcome is unknown.
            return Result.PENDING;
        }
        store.complete(expected);
        return Result.COMPLETE;
    }

    private static boolean validIdentifier(String value, int maxLength) {
        return value != null
                && !value.isBlank()
                && value.length() <= maxLength
                && value.chars().noneMatch(Character::isISOControl);
    }
}
