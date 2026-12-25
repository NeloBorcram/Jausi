package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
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

class AdminStatusResumeSafetyTest {
    @Test
    void resumeWithANewSessionDuringReadbackRemainsPendingRatherThanClaimingCompletion() {
        var reader = mock(TargetAuthority.class);
        var support = mock(KeycloakSupportClient.class);
        String digest = "a".repeat(64);
        when(reader.read(8L))
                .thenReturn(
                        new TargetState(
                                8L, "synthetic-subject", digest, false, Set.of(AppRole.USER), true),
                        new TargetState(
                                8L,
                                "synthetic-subject",
                                digest,
                                true,
                                Set.of(AppRole.USER),
                                false));
        var intent = new Intent(UUID.randomUUID(), 1L, 8L, digest, Action.RESUME, null);
        assertThat(new AdminIdentityMutation(reader, support).applyAndVerify(intent))
                .isEqualTo(Outcome.UNKNOWN);
        verify(support).setEnabled("synthetic-subject", true);
        verifyNoMoreInteractions(support);
    }

    @Test
    void statusOnlyRuntimeCannotResumeADisabledAccountWithRetainedSessions() {
        var reader = mock(TargetAuthority.class);
        var support = mock(KeycloakSupportClient.class);
        String digest = "a".repeat(64);
        when(reader.read(8L))
                .thenReturn(
                        new TargetState(
                                8L,
                                "synthetic-subject",
                                digest,
                                false,
                                Set.of(AppRole.USER),
                                false));
        var intent = new Intent(UUID.randomUUID(), 1L, 8L, digest, Action.RESUME, null);
        assertThat(new AdminIdentityMutation(reader, support).applyAndVerify(intent))
                .isEqualTo(Outcome.CONFIRMED_FAILURE);
        verifyNoInteractions(support);
    }
}
