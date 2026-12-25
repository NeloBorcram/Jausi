package at.jausi.account;

import at.jausi.account.AdminActionCoordinator.Intent;
import at.jausi.account.AdminActionCoordinator.Mutation;
import at.jausi.account.AdminActionCoordinator.Outcome;
import at.jausi.account.AdminActionPolicy.Action;
import java.util.EnumSet;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * Mutation adapter for a durably reserved, reauthorized coordinator intent. The authority must
 * derive the binding digest from the stored issuer/subject, bind the provider response to that
 * identity, and obtain uncached effective roles, enabled status and session state. No Spring bean,
 * network configuration or endpoint. The coordinator owns serialization and actor authorization.
 */
final class AdminIdentityMutation implements Mutation {
    private static final Pattern SUBJECT = Pattern.compile("[A-Za-z0-9_-]{1,255}");
    private static final Pattern DIGEST = Pattern.compile("[0-9a-f]{64}");

    interface TargetAuthority {
        /** Null or exception when a complete authoritative observation cannot be made. */
        TargetState read(long targetId);

        /** Fresh non-composite role representation of the application client. */
        JsonNode roleDefinition(AppRole role);
    }

    record TargetState(
            long targetId,
            String subject,
            String bindingDigest,
            boolean enabled,
            Set<AppRole> roles,
            boolean noActiveSessions) {
        TargetState {
            roles = roles == null ? null : Set.copyOf(roles);
        }

        boolean matches(Intent intent) {
            return targetId == intent.targetId()
                    && subject != null
                    && SUBJECT.matcher(subject).matches()
                    && bindingDigest != null
                    && DIGEST.matcher(bindingDigest).matches()
                    && bindingDigest.equals(intent.targetBindingDigest())
                    && roles != null
                    && roles.contains(AppRole.USER);
        }

        @Override
        public String toString() {
            return "TargetState[redacted]";
        }
    }

    private final TargetAuthority authority;
    private final KeycloakSupportClient support;
    private final KeycloakRoleWriteClient roles;

    /** Status-only composition deliberately has no role-writing credential or client. */
    AdminIdentityMutation(TargetAuthority authority, KeycloakSupportClient support) {
        this.authority = Objects.requireNonNull(authority);
        this.support = Objects.requireNonNull(support);
        this.roles = null;
    }

    AdminIdentityMutation(
            TargetAuthority authority,
            KeycloakSupportClient support,
            KeycloakRoleWriteClient roles) {
        this.authority = Objects.requireNonNull(authority);
        this.support = Objects.requireNonNull(support);
        this.roles = Objects.requireNonNull(roles);
    }

    @Override
    public Outcome applyAndVerify(Intent intent) {
        if (!validIntent(intent)) return Outcome.UNKNOWN;
        try {
            TargetState before = authority.read(intent.targetId());
            if (before == null || !before.matches(intent) || !canChange(before, intent)) {
                return Outcome.UNKNOWN;
            }
            // The new status-only runtime must not resurrect sessions retained while an
            // account was disabled. No mutation has been sent, so this is a confirmed failure.
            if (roles == null && intent.action() == Action.RESUME && !before.noActiveSessions()) {
                return Outcome.CONFIRMED_FAILURE;
            }
            String subject = before.subject();
            boolean expectedEnabled = before.enabled();
            Set<AppRole> expectedRoles = EnumSet.copyOf(before.roles());
            switch (intent.action()) {
                case SEND_VERIFICATION_EMAIL -> {
                    support.sendVerificationEmail(subject);
                    return Outcome.UNKNOWN;
                }
                case SEND_PASSWORD_RESET -> {
                    support.sendPasswordResetEmail(subject);
                    return Outcome.UNKNOWN;
                }
                case SUSPEND, RESUME -> {
                    expectedEnabled = intent.action() == Action.RESUME;
                    support.setEnabled(subject, expectedEnabled);
                }
                case GRANT_ROLE, REVOKE_ROLE -> {
                    if (roles == null) return Outcome.UNKNOWN;
                    JsonNode definition = authority.roleDefinition(intent.role());
                    if (definition == null) return Outcome.UNKNOWN;
                    if (intent.action() == Action.GRANT_ROLE) {
                        roles.grant(subject, intent.role(), definition);
                        expectedRoles.add(intent.role());
                    } else {
                        roles.revoke(subject, intent.role(), definition);
                        expectedRoles.remove(intent.role());
                    }
                }
            }

            // An acknowledged write proves neither the intended effect nor that existing sessions
            // were removed. Recheck binding and exact expected state before any further dispatch.
            TargetState after = authority.read(intent.targetId());
            if (!verified(after, intent, subject, expectedEnabled, expectedRoles)) {
                return Outcome.UNKNOWN;
            }
            if (roles == null && intent.action() == Action.RESUME && !after.noActiveSessions()) {
                return Outcome.UNKNOWN;
            }
            if (intent.action() != Action.RESUME) {
                support.logoutAllSessions(subject);
                TargetState finalState = authority.read(intent.targetId());
                if (!verified(finalState, intent, subject, expectedEnabled, expectedRoles)
                        || !finalState.noActiveSessions()) {
                    return Outcome.UNKNOWN;
                }
            }
            return Outcome.SUCCESS;
        } catch (RuntimeException unavailable) {
            // Unknown effect: no retry, no secret/provider response propagation.
            return Outcome.UNKNOWN;
        }
    }

    private static boolean validIntent(Intent intent) {
        if (intent == null
                || intent.operationId() == null
                || intent.actorId() <= 0
                || intent.targetId() <= 0
                || intent.actorId() == intent.targetId()
                || intent.targetBindingDigest() == null
                || !DIGEST.matcher(intent.targetBindingDigest()).matches()
                || intent.action() == null) {
            return false;
        }
        boolean roleAction =
                intent.action() == Action.GRANT_ROLE || intent.action() == Action.REVOKE_ROLE;
        return roleAction
                ? intent.role() != null && intent.role() != AppRole.USER
                : intent.role() == null;
    }

    private static boolean canChange(TargetState state, Intent intent) {
        return switch (intent.action()) {
            case SUSPEND, SEND_VERIFICATION_EMAIL, SEND_PASSWORD_RESET -> state.enabled();
            case RESUME -> !state.enabled();
            case GRANT_ROLE -> state.enabled() && !state.roles().contains(intent.role());
            case REVOKE_ROLE -> state.roles().contains(intent.role());
        };
    }

    private static boolean verified(
            TargetState observed,
            Intent intent,
            String subject,
            boolean enabled,
            Set<AppRole> roles) {
        return observed != null
                && observed.matches(intent)
                && subject.equals(observed.subject())
                && observed.enabled() == enabled
                && observed.roles().equals(roles);
    }
}
