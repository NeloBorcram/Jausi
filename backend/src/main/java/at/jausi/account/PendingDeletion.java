package at.jausi.account;

import java.time.Instant;
import java.util.UUID;

record PendingDeletion(UUID operationId, long targetId, Instant requestedAt) {
    static PendingDeletion from(LinkedDeletionStore.Pending p) {
        return new PendingDeletion(p.operation(), p.target().accountId(), p.requestedAt());
    }
}
