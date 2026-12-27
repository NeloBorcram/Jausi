package at.jausi.account;

import java.util.Objects;
import java.util.Set;

/**
 * Decision policy for approved support and role actions. Call only with fresh effective actor roles
 * and authoritative target roles. The enabled OWNER count is authoritative, evaluated under the
 * realm's mutation serialization; an unknown count cannot authorize removal of an enabled OWNER.
 * The policy does not authenticate, lock, mutate or expose an endpoint.
 */
final class AdminActionPolicy {
    enum Action {
        SUSPEND,
        RESUME,
        SEND_VERIFICATION_EMAIL,
        SEND_PASSWORD_RESET,
        GRANT_ROLE,
        REVOKE_ROLE
    }

    private AdminActionPolicy() {}

    static boolean permitted(
            long actorId,
            Set<AppRole> actorRoles,
            long targetId,
            Set<AppRole> targetRoles,
            boolean targetEnabled,
            Action action,
            AppRole role,
            int confirmedEnabledOwners) {
        if (actorId <= 0
                || targetId <= 0
                || actorId == targetId
                || !validRoles(actorRoles)
                || !validRoles(targetRoles)
                || action == null) {
            return false;
        }
        boolean owner = actorRoles.contains(AppRole.OWNER);
        boolean roleAction = action == Action.GRANT_ROLE || action == Action.REVOKE_ROLE;
        if (roleAction) {
            if (role == null || role == AppRole.USER) return false;
            if (!owner
                    && (!actorRoles.contains(AppRole.ADMIN)
                            || role != AppRole.MODERATOR
                            || !moderatorTarget(targetRoles))) {
                return false;
            }
        } else if (role != null
                || (!owner
                        && (!actorRoles.contains(AppRole.ADMIN)
                                || !targetRoles.equals(Set.of(AppRole.USER))))) {
            return false;
        }
        if (targetEnabled
                && targetRoles.contains(AppRole.OWNER)
                && (action == Action.SUSPEND
                        || (action == Action.REVOKE_ROLE && role == AppRole.OWNER))
                && confirmedEnabledOwners < 2) {
            return false;
        }
        return switch (action) {
            case SUSPEND, SEND_VERIFICATION_EMAIL, SEND_PASSWORD_RESET -> targetEnabled;
            case RESUME -> !targetEnabled;
            case GRANT_ROLE -> targetEnabled && !targetRoles.contains(role);
            case REVOKE_ROLE -> targetRoles.contains(role);
        };
    }

    static boolean moderatorTarget(Set<AppRole> roles) {
        return Set.of(AppRole.USER).equals(roles)
                || Set.of(AppRole.USER, AppRole.MODERATOR).equals(roles);
    }

    private static boolean validRoles(Set<AppRole> roles) {
        return roles != null
                && roles.stream().allMatch(Objects::nonNull)
                && roles.contains(AppRole.USER);
    }
}
