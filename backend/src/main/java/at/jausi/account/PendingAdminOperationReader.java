package at.jausi.account;

import at.jausi.account.AdminActionPolicy.Action;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** Dormant diagnostic reader. A snapshot is not evidence that an external action completed. */
final class PendingAdminOperationReader {
    private final AdminActionLedgerRepository ledger;

    PendingAdminOperationReader(AdminActionLedgerRepository ledger) {
        this.ledger = Objects.requireNonNull(ledger);
    }

    Optional<Pending> read() {
        try {
            var rows = ledger.pendingOperations();
            if (rows.isEmpty()) return Optional.empty();
            if (rows.size() != 1) throw unavailable();

            var row = rows.getFirst();
            UUID operationId = row.getOperationId();
            Long actorId = row.getActorId();
            Long targetId = row.getTargetId();
            if (operationId == null
                    || actorId == null
                    || actorId <= 0
                    || targetId == null
                    || targetId <= 0
                    || actorId.equals(targetId)
                    || !Boolean.FALSE.equals(row.getResultPresent())) {
                throw unavailable();
            }

            Action action = Action.valueOf(row.getAction());
            String rawRole = row.getTargetRole();
            AppRole role = rawRole == null ? null : AppRole.valueOf(rawRole);
            if (action == Action.GRANT_ROLE || action == Action.REVOKE_ROLE) {
                if (role == null || role == AppRole.USER) throw unavailable();
            } else if (role != null) {
                throw unavailable();
            }

            return Optional.of(
                    new Pending(
                            operationId,
                            actorId,
                            targetId,
                            action,
                            role,
                            Instant.ofEpochMilli(row.getOccurredAtMillis())));
        } catch (RuntimeException failed) {
            // No provider data or database details may escape this diagnostic boundary.
            throw unavailable();
        }
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Administrative pending state unavailable");
    }

    record Pending(
            UUID operationId,
            long actorId,
            long targetId,
            Action action,
            AppRole role,
            Instant occurredAt) {
        @Override
        public String toString() {
            return "Pending[redacted]";
        }
    }
}
