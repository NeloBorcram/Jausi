package at.jausi.account;

import java.util.Set;
import java.util.UUID;

final class LinkedDeletionService {
    private final LinkedDeletionStore store;
    private final LinkedAccountDeletion.IdentityRemoval removal;
    private final AdminIdentityMutation.TargetAuthority authority;
    private final AccountService sessions;

    LinkedDeletionService(
            LinkedDeletionStore store,
            LinkedAccountDeletion.IdentityRemoval removal,
            AdminIdentityMutation.TargetAuthority authority,
            AccountService sessions) {
        this.store = store;
        this.removal = removal;
        this.authority = authority;
        this.sessions = sessions;
    }

    boolean eligible(Account account) {
        if (!account.isLinked()) return false;
        try {
            var state = authority.read(account.getId());
            return state.targetId() == account.getId()
                    && state.roles().equals(Set.of(AppRole.USER));
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    LinkedAccountDeletion.Result delete(Account account) {
        if (!eligible(account)) return LinkedAccountDeletion.Result.NOT_FOUND_OR_UNAVAILABLE;
        return process(
                new LinkedAccountDeletion.Target(
                        account.getId(), account.getOidcIssuer(), account.getOidcSubject()),
                account.getEmail());
    }

    LinkedAccountDeletion.Result retry(UUID operation, long actor) {
        var pending =
                store.pending().stream()
                        .filter(p -> p.operation().equals(operation))
                        .findFirst()
                        .orElseThrow();
        store.recordRetry(operation, actor);
        return process(pending.target(), null);
    }

    private LinkedAccountDeletion.Result process(
            LinkedAccountDeletion.Target target, String email) {
        var coordinator =
                new LinkedAccountDeletion(
                        store,
                        candidate -> {
                            if (email != null) sessions.endSessions(email);
                            return removal.removeAndConfirmAbsent(candidate);
                        });
        try {
            return coordinator.process(target.accountId(), target.issuer(), target.subject());
        } catch (RuntimeException unavailable) {
            if (store.isPending(target.accountId())) return LinkedAccountDeletion.Result.PENDING;
            throw new IllegalStateException("Deletion unavailable");
        }
    }
}
