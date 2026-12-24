package at.jausi.account;

import at.jausi.account.AdminActionPolicy.Action;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Dormant operation ordering; no endpoint, gateway or Spring bean. Call only with an actor derived
 * from a trusted current session. A future adapter must derive the target binding from the stored
 * issuer/subject, confirm live identity and effective actor roles, and enforce private realm
 * access. Manual recovery cannot run concurrently with this coordinator. No automatic replay is
 * allowed.
 */
final class AdminActionCoordinator {
    enum Outcome {
        SUCCESS,
        CONFIRMED_FAILURE,
        UNKNOWN
    }

    enum Result {
        DENIED,
        UNAVAILABLE,
        BUSY,
        PENDING,
        COMPLETE,
        CONFIRMED_FAILURE
    }

    record Intent(
            UUID operationId,
            long actorId,
            long targetId,
            String targetBindingDigest,
            Action action,
            AppRole role) {}

    record Observation(
            long actorId,
            Set<AppRole> actorRoles,
            long targetId,
            Set<AppRole> targetRoles,
            boolean targetEnabled,
            int confirmedEnabledOwners,
            String targetBindingDigest) {
        Observation {
            actorRoles = copyRoles(actorRoles);
            targetRoles = copyRoles(targetRoles);
        }

        private static Set<AppRole> copyRoles(Set<AppRole> roles) {
            try {
                return roles == null ? null : Set.copyOf(roles);
            } catch (RuntimeException malformed) {
                return null;
            }
        }

        boolean validFor(long expectedActor, long expectedTarget) {
            return actorId == expectedActor
                    && targetId == expectedTarget
                    && actorRoles != null
                    && actorRoles.contains(AppRole.USER)
                    && targetRoles != null
                    && targetRoles.contains(AppRole.USER)
                    && targetBindingDigest != null
                    && targetBindingDigest.matches("[0-9a-f]{64}");
        }

        boolean permits(Action action, AppRole role) {
            return AdminActionPolicy.permitted(
                    actorId,
                    actorRoles,
                    targetId,
                    targetRoles,
                    targetEnabled,
                    action,
                    role,
                    confirmedEnabledOwners);
        }
    }

    interface Ledger {
        /**
         * True only after durable reservation; false only for confirmed absence of a commitment.
         */
        boolean reserve(Intent intent);

        /** True only after durable terminal commit. UNKNOWN is never a terminal outcome. */
        boolean recordVerifiedResult(Intent intent, Outcome outcome);
    }

    @FunctionalInterface
    interface Authority {
        /** No caching: linked target and actor state must come from current authoritative reads. */
        Observation observe(long actorId, long targetId);
    }

    @FunctionalInterface
    interface Mutation {
        /**
         * One dispatch. Must recheck the exact target binding when applying and confirming state.
         * SUCCESS includes every required session revocation. CONFIRMED_FAILURE means absence of
         * effects is proved. HTTP status alone, ambiguous mail delivery and partial failure may not
         * claim either terminal outcome.
         */
        Outcome applyAndVerify(Intent intent);
    }

    private final Ledger ledger;
    private final Authority authority;
    private final Mutation mutation;

    AdminActionCoordinator(Ledger ledger, Authority authority, Mutation mutation) {
        this.ledger = Objects.requireNonNull(ledger);
        this.authority = Objects.requireNonNull(authority);
        this.mutation = Objects.requireNonNull(mutation);
    }

    Result execute(UUID operationId, long actorId, long targetId, Action action, AppRole role) {
        if (operationId == null
                || actorId <= 0
                || targetId <= 0
                || actorId == targetId
                || action == null) {
            return Result.DENIED;
        }
        final Observation before;
        try {
            before = authority.observe(actorId, targetId);
            if (before == null || !before.validFor(actorId, targetId)) return Result.UNAVAILABLE;
            if (!before.permits(action, role)) return Result.DENIED;
        } catch (RuntimeException unavailable) {
            return Result.UNAVAILABLE;
        }
        Intent intent =
                new Intent(
                        operationId, actorId, targetId, before.targetBindingDigest(), action, role);
        try {
            // No dispatch until the durable reservation has committed. A thrown failure can mean
            // an unknown commit result; the same operation must be reconciled, not replayed.
            if (!ledger.reserve(intent)) return Result.BUSY;

            // The first observation only filters unauthorized requests; it cannot protect state
            // changing between observation and acquisition of the realm's unique pending slot.
            Observation after = authority.observe(actorId, targetId);
            if (after == null || !after.validFor(actorId, targetId)) return Result.PENDING;
            if (!intent.targetBindingDigest().equals(after.targetBindingDigest())
                    || !after.permits(action, role)) {
                // No dispatch took place; release only with an explicit committed no-effect event.
                return finish(intent, Outcome.CONFIRMED_FAILURE, Result.DENIED);
            }
            Outcome outcome = mutation.applyAndVerify(intent);
            if (outcome == Outcome.SUCCESS) return finish(intent, outcome, Result.COMPLETE);
            if (outcome == Outcome.CONFIRMED_FAILURE)
                return finish(intent, outcome, Result.CONFIRMED_FAILURE);
            return Result.PENDING;
        } catch (RuntimeException unavailable) {
            // Keep the durable intent intact on uncertain effects or missing result commits.
            return Result.PENDING;
        }
    }

    private Result finish(Intent intent, Outcome outcome, Result completed) {
        return ledger.recordVerifiedResult(intent, outcome) ? completed : Result.PENDING;
    }
}
