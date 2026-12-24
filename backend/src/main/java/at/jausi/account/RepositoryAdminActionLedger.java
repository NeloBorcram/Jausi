package at.jausi.account;

import java.util.Objects;

/** Internal dormant adapter; the backing repository commits each append before returning. */
final class RepositoryAdminActionLedger implements AdminActionCoordinator.Ledger {
    private final AdminActionLedgerRepository repository;

    RepositoryAdminActionLedger(AdminActionLedgerRepository repository) {
        this.repository = Objects.requireNonNull(repository);
    }

    @Override
    public boolean reserve(AdminActionCoordinator.Intent intent) {
        int inserted =
                repository.recordIntent(
                        intent.operationId(),
                        intent.actorId(),
                        intent.targetId(),
                        intent.action().name(),
                        intent.role() == null ? null : intent.role().name(),
                        intent.targetBindingDigest());
        // Conflicts and storage errors throw, preserving conservative unknown-commit handling.
        if (inserted != 1) throw new IllegalStateException("Admin intent not confirmed");
        return true;
    }

    @Override
    public boolean recordVerifiedResult(
            AdminActionCoordinator.Intent intent, AdminActionCoordinator.Outcome outcome) {
        if (outcome == null || outcome == AdminActionCoordinator.Outcome.UNKNOWN) {
            throw new IllegalArgumentException("Terminal outcome required");
        }
        return repository.recordVerifiedResult(intent.operationId(), outcome.name()) == 1;
    }
}
