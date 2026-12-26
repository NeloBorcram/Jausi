package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import at.jausi.account.AdminIdentityMutation.TargetState;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** Tests real coordinator composition without a live provider or database write. */
class StagingAdminCommandIntegrationTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String ACTOR_SUBJECT = "synthetic-actor";
    private static final String TARGET_SUBJECT = "synthetic-target";
    private static final String ACTOR_DIGEST =
            "31d133019e19451dade76d9d3b1ca4cfb95a919d4f40368c52a1e935d2a3c4c8";
    private static final String TARGET_DIGEST =
            "b460595881e2b9fcddde29ba647bf96226f60f38f1edf1918c8c9dd72525561a";
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final AdminActionLedgerRepository ledger = mock(AdminActionLedgerRepository.class);
    private final StagingAdminTargetAuthority reader = stagingReader();

    private static StagingAdminTargetAuthority stagingReader() {
        var reader = mock(StagingAdminTargetAuthority.class);
        when(reader.issuer()).thenReturn(ISSUER);
        return reader;
    }

    private final KeycloakSupportClient support = mock(KeycloakSupportClient.class);
    private final KeycloakRoleWriteClient roleWrites = mock(KeycloakRoleWriteClient.class);
    private final StagingAdminCommand command =
            new StagingAdminCommand(current, roles, ledger, reader, support, roleWrites);

    @Test
    void durableReservationPrecedesDispatchAndVerifiedRevocationPrecedesTerminalResult() {
        ready();
        when(reader.read(8L))
                .thenReturn(
                        target(true, false),
                        target(true, false),
                        target(true, false),
                        target(false, false),
                        target(false, true));

        assertEquals(Result.COMPLETE, command.execute(8L, Action.SUSPEND, null));

        var sequence = inOrder(ledger, reader, support);
        var operation = ArgumentCaptor.forClass(UUID.class);
        sequence.verify(reader).issuer();
        sequence.verify(reader).read(8L);
        sequence.verify(reader).read(4L);
        sequence.verify(ledger)
                .recordIntent(
                        operation.capture(),
                        eq(4L),
                        eq(8L),
                        eq("SUSPEND"),
                        isNull(),
                        eq(TARGET_DIGEST));
        sequence.verify(reader).read(8L);
        sequence.verify(reader).read(4L);
        sequence.verify(reader).read(8L);
        sequence.verify(support).setEnabled(TARGET_SUBJECT, false);
        sequence.verify(reader).read(8L);
        sequence.verify(support).logoutAllSessions(TARGET_SUBJECT);
        sequence.verify(reader).read(8L);
        sequence.verify(ledger)
                .matchesPendingIntent(
                        eq(operation.getValue()),
                        eq(4L),
                        eq(8L),
                        eq("SUSPEND"),
                        isNull(),
                        eq(TARGET_DIGEST));
        sequence.verify(ledger).recordVerifiedResult(operation.getValue(), "SUCCESS");
        sequence.verifyNoMoreInteractions();
        verifyNoInteractions(roleWrites);
    }

    @Test
    void ambiguousReservationCannotDispatchOrRecordAnOutcome() {
        ready();
        when(ledger.recordIntent(any(), eq(4L), eq(8L), eq("SUSPEND"), isNull(), eq(TARGET_DIGEST)))
                .thenThrow(new IllegalStateException("synthetic ambiguous commit"));

        assertEquals(Result.PENDING, command.execute(8L, Action.SUSPEND, null));

        verifyNoInteractions(support, roleWrites);
        verify(ledger, never()).recordVerifiedResult(any(), any());
    }

    @Test
    void actorRoleLostAfterReservationConfirmsNoEffectWithoutCallingProvider() {
        ready();
        when(roles.sensitiveRoles()).thenReturn(OWNER, OWNER, OWNER, OWNER, USER);

        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));

        verifyNoInteractions(support, roleWrites);
        verify(ledger).recordVerifiedResult(any(), eq("CONFIRMED_FAILURE"));
    }

    @Test
    void acknowledgementWithoutSessionReadbackNeverReleasesReservation() {
        ready();
        when(reader.read(8L))
                .thenReturn(
                        target(true, false),
                        target(true, false),
                        target(true, false),
                        target(false, false),
                        target(false, false));

        assertEquals(Result.PENDING, command.execute(8L, Action.SUSPEND, null));

        verify(support).setEnabled(TARGET_SUBJECT, false);
        verify(support).logoutAllSessions(TARGET_SUBJECT);
        verify(ledger, never()).recordVerifiedResult(any(), any());
        verifyNoInteractions(roleWrites);
    }

    private void ready() {
        Account account = mock(Account.class);
        when(account.getId()).thenReturn(4L);
        when(account.isLinked()).thenReturn(true);
        when(account.matchesIdentity(ISSUER, ACTOR_SUBJECT)).thenReturn(true);
        when(current.get()).thenReturn(account);
        when(roles.sensitiveRoles()).thenReturn(OWNER);
        when(reader.read(4L))
                .thenReturn(new TargetState(4, ACTOR_SUBJECT, ACTOR_DIGEST, true, OWNER, false));
        when(reader.read(8L)).thenReturn(target(true, false));
        when(ledger.recordIntent(any(), eq(4L), eq(8L), eq("SUSPEND"), isNull(), eq(TARGET_DIGEST)))
                .thenReturn(1);
        when(ledger.matchesPendingIntent(
                        any(), eq(4L), eq(8L), eq("SUSPEND"), isNull(), eq(TARGET_DIGEST)))
                .thenReturn(true);
        when(ledger.recordVerifiedResult(any(), any())).thenReturn(1);
    }

    private static TargetState target(boolean enabled, boolean noSessions) {
        return new TargetState(8, TARGET_SUBJECT, TARGET_DIGEST, enabled, USER, noSessions);
    }
}
