package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.calls;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionCoordinator.Intent;
import at.jausi.account.AdminActionCoordinator.Outcome;
import at.jausi.account.AdminActionPolicy.Action;
import at.jausi.account.AdminIdentityMutation.TargetAuthority;
import at.jausi.account.AdminIdentityMutation.TargetState;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class AdminIdentityMutationTest {
    private static final UUID OP = UUID.fromString("12345678-1234-4234-8234-123456789abc");
    private static final String BINDING = "a".repeat(64);
    private static final String SUBJECT = "synthetic-user";
    private static final Set<AppRole> MEMBER = Set.of(AppRole.USER);
    private static final Set<AppRole> ADMIN = Set.of(AppRole.USER, AppRole.ADMIN);
    private static final JsonNode DEFINITION =
            JsonMapper.builder()
                    .build()
                    .readTree(
                            """
                            {"id":"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee","name":"ADMIN",
                            "containerId":"11111111-2222-4333-8444-555555555555","clientRole":true,"composite":false}
                            """);

    private final TargetAuthority authority = mock(TargetAuthority.class);
    private final KeycloakSupportClient support = mock(KeycloakSupportClient.class);
    private final KeycloakRoleWriteClient roles = mock(KeycloakRoleWriteClient.class);
    private final AdminIdentityMutation mutation =
            new AdminIdentityMutation(authority, support, roles);

    @Test
    void suspendRequiresBoundReadbackConfirmedDisabledAndNoSessions() {
        when(authority.read(2))
                .thenReturn(
                        state(true, MEMBER, false),
                        state(false, MEMBER, false),
                        state(false, MEMBER, true));
        assertEquals(Outcome.SUCCESS, mutation.applyAndVerify(intent(Action.SUSPEND, null)));
        var order = inOrder(authority, support);
        order.verify(authority, calls(1)).read(2);
        order.verify(support).setEnabled(SUBJECT, false);
        order.verify(authority, calls(1)).read(2);
        order.verify(support).logoutAllSessions(SUBJECT);
        order.verify(authority, calls(1)).read(2);
        order.verifyNoMoreInteractions();
        verifyNoInteractions(roles);
    }

    @Test
    void grantAndRevokeRequireFreshDefinitionEffectiveMappingAndNoSessions() {
        when(authority.read(2))
                .thenReturn(
                        state(true, MEMBER, false),
                        state(true, ADMIN, false),
                        state(true, ADMIN, true),
                        state(true, ADMIN, false),
                        state(true, MEMBER, false),
                        state(true, MEMBER, true));
        when(authority.roleDefinition(AppRole.ADMIN)).thenReturn(DEFINITION);
        assertEquals(
                Outcome.SUCCESS, mutation.applyAndVerify(intent(Action.GRANT_ROLE, AppRole.ADMIN)));
        assertEquals(
                Outcome.SUCCESS,
                mutation.applyAndVerify(intent(Action.REVOKE_ROLE, AppRole.ADMIN)));
        var order = inOrder(authority, roles, support);
        for (Action action : new Action[] {Action.GRANT_ROLE, Action.REVOKE_ROLE}) {
            order.verify(authority, calls(1)).read(2);
            order.verify(authority).roleDefinition(AppRole.ADMIN);
            if (action == Action.GRANT_ROLE)
                order.verify(roles).grant(SUBJECT, AppRole.ADMIN, DEFINITION);
            else order.verify(roles).revoke(SUBJECT, AppRole.ADMIN, DEFINITION);
            order.verify(authority, calls(1)).read(2);
            order.verify(support).logoutAllSessions(SUBJECT);
            order.verify(authority, calls(1)).read(2);
        }
        order.verifyNoMoreInteractions();
    }

    @Test
    void resumeRequiresReadbackWithoutAnyUnrelatedWrite() {
        when(authority.read(2)).thenReturn(state(false, MEMBER, true), state(true, MEMBER, true));
        assertEquals(Outcome.SUCCESS, mutation.applyAndVerify(intent(Action.RESUME, null)));
        var order = inOrder(authority, support);
        order.verify(authority, calls(1)).read(2);
        order.verify(support).setEnabled(SUBJECT, true);
        order.verify(authority, calls(1)).read(2);
        order.verifyNoMoreInteractions();
        verifyNoInteractions(roles);
    }

    @Test
    void mailAcknowledgementDoesNotClaimVerifiedDeliveryOrRetry() {
        when(authority.read(2)).thenReturn(state(true, MEMBER, false));
        assertEquals(
                Outcome.UNKNOWN,
                mutation.applyAndVerify(intent(Action.SEND_VERIFICATION_EMAIL, null)));
        assertEquals(
                Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SEND_PASSWORD_RESET, null)));
        verify(support).sendVerificationEmail(SUBJECT);
        verify(support).sendPasswordResetEmail(SUBJECT);
        verifyNoMoreInteractions(support);
        verifyNoInteractions(roles);
    }

    @Test
    void missingOrChangedTargetBeforeDispatchPreventsAnyWrite() {
        when(authority.read(2))
                .thenReturn(
                        null,
                        new TargetState(2, SUBJECT, "b".repeat(64), true, MEMBER, false),
                        new TargetState(3, SUBJECT, BINDING, true, MEMBER, false),
                        new TargetState(2, "bad/subject", BINDING, true, MEMBER, false));
        for (int i = 0; i < 4; i++) {
            assertEquals(Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SUSPEND, null)));
        }
        verifyNoInteractions(support, roles);
    }

    @Test
    void unconfirmedStateAfterAcknowledgementCannotCloseOrRetarget() {
        when(authority.read(2))
                .thenReturn(
                        state(true, MEMBER, false),
                        new TargetState(2, "different-subject", BINDING, false, MEMBER, false));
        assertEquals(Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SUSPEND, null)));
        verify(support).setEnabled(SUBJECT, false);
        verifyNoMoreInteractions(support);
        verifyNoInteractions(roles);
    }

    @Test
    void unchangedStatusAfterAcknowledgementRemainsUnknown() {
        when(authority.read(2)).thenReturn(state(true, MEMBER, false));
        assertEquals(Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SUSPEND, null)));
        verify(support).setEnabled(SUBJECT, false);
        verifyNoMoreInteractions(support);
        verifyNoInteractions(roles);
    }

    @Test
    void sessionRevocationAcknowledgementWithoutSessionReadbackRemainsUnknown() {
        when(authority.read(2))
                .thenReturn(
                        state(true, MEMBER, false),
                        state(false, MEMBER, false),
                        state(false, MEMBER, false));
        assertEquals(Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SUSPEND, null)));
        verify(support).setEnabled(SUBJECT, false);
        verify(support).logoutAllSessions(SUBJECT);
        verifyNoMoreInteractions(support);
    }

    @Test
    void failedOrAmbiguousWriteNeverRetriesOrClaimsNoEffect() {
        when(authority.read(2)).thenReturn(state(true, MEMBER, false));
        doThrow(new IllegalStateException("synthetic ambiguous acknowledgement"))
                .when(support)
                .setEnabled(SUBJECT, false);
        assertEquals(Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SUSPEND, null)));
        verify(support).setEnabled(SUBJECT, false);
        verifyNoMoreInteractions(support);
        verifyNoInteractions(roles);
    }

    @Test
    void absentRoleDefinitionCannotDispatch() {
        when(authority.read(2)).thenReturn(state(true, MEMBER, false));
        assertEquals(
                Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.GRANT_ROLE, AppRole.ADMIN)));
        verifyNoInteractions(roles, support);
    }

    @Test
    void noOpOrInvalidActionCannotDispatch() {
        when(authority.read(2)).thenReturn(state(true, MEMBER, false));
        assertEquals(Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.RESUME, null)));
        assertEquals(
                Outcome.UNKNOWN,
                mutation.applyAndVerify(intent(Action.REVOKE_ROLE, AppRole.ADMIN)));
        assertEquals(
                Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.GRANT_ROLE, AppRole.USER)));
        assertEquals(
                Outcome.UNKNOWN, mutation.applyAndVerify(intent(Action.SUSPEND, AppRole.ADMIN)));
        verifyNoInteractions(roles, support);
    }

    private static Intent intent(Action action, AppRole role) {
        return new Intent(OP, 1, 2, BINDING, action, role);
    }

    private static TargetState state(boolean enabled, Set<AppRole> roles, boolean noSessions) {
        return new TargetState(2, SUBJECT, BINDING, enabled, roles, noSessions);
    }
}
