package at.jausi.account;

import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Command boundary for staging administration; runtime composition is separately default-disabled.
 * Activation and retention remain subject to T23. Only verifiable state changes reach the
 * coordinator.
 */
final class StagingAdminCommand {
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final AdminActionCoordinator coordinator;

    StagingAdminCommand(
            CurrentAccount current, CurrentRoles roles, AdminActionCoordinator coordinator) {
        this.current = Objects.requireNonNull(current);
        this.roles = Objects.requireNonNull(roles);
        this.coordinator = Objects.requireNonNull(coordinator);
    }

    /** Composition without network activity, Spring registration or configuration changes. */
    StagingAdminCommand(
            CurrentAccount current,
            CurrentRoles roles,
            AdminActionLedgerRepository ledger,
            StagingAdminTargetAuthority reader,
            KeycloakSupportClient support) {
        this(
                current,
                roles,
                new AdminActionCoordinator(
                        new AdminActionLedgerAdapter(ledger),
                        new AdminOperationAuthority(current, roles, reader, reader.issuer()),
                        new AdminIdentityMutation(reader, support)));
    }

    /** Composition without network activity, Spring registration or configuration changes. */
    StagingAdminCommand(
            CurrentAccount current,
            CurrentRoles roles,
            AdminActionLedgerRepository ledger,
            StagingAdminTargetAuthority reader,
            KeycloakSupportClient support,
            KeycloakRoleWriteClient roleWrites) {
        this(
                current,
                roles,
                new AdminActionCoordinator(
                        new AdminActionLedgerAdapter(ledger),
                        new AdminOperationAuthority(current, roles, reader, reader.issuer()),
                        new AdminIdentityMutation(reader, support, roleWrites)));
    }

    Result execute(long targetId, Action action, AppRole role) {
        if (targetId <= 0 || !supported(action, role)) return Result.DENIED;

        final long actor;
        try {
            Account account = current.get();
            if (account == null || !account.isLinked() || account.getId() == null) {
                return Result.DENIED;
            }
            actor = account.getId();
            if (actor <= 0 || actor == targetId) return Result.DENIED;
            Set<AppRole> effective = Set.copyOf(roles.sensitiveRoles());
            if (!effective.contains(AppRole.USER)) return Result.DENIED;
            boolean owner = effective.contains(AppRole.OWNER);
            if (!owner
                    && (!effective.contains(AppRole.ADMIN)
                            || (role != null && role != AppRole.MODERATOR))) {
                return Result.DENIED;
            }
        } catch (RuntimeException unavailable) {
            return Result.UNAVAILABLE;
        }

        try {
            // Neither the actor nor operation ID may be supplied by a caller. The coordinator
            // reauthorizes actor, target and role after reserving the durable operation slot.
            Result result = coordinator.execute(UUID.randomUUID(), actor, targetId, action, role);
            return result == null ? Result.PENDING : result;
        } catch (RuntimeException unknown) {
            // A dispatch may have begun. Never imply success, expose details or retry.
            return Result.PENDING;
        }
    }

    private static boolean supported(Action action, AppRole role) {
        if (action == null) return false;
        return switch (action) {
            case SUSPEND, RESUME -> role == null;
            case GRANT_ROLE, REVOKE_ROLE -> role != null && role != AppRole.USER;
            // Mail delivery cannot currently be confirmed. Do not reserve the global slot.
            case SEND_VERIFICATION_EMAIL, SEND_PASSWORD_RESET -> false;
        };
    }
}
