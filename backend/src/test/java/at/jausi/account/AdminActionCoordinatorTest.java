package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionCoordinator.Authority;
import at.jausi.account.AdminActionCoordinator.Intent;
import at.jausi.account.AdminActionCoordinator.Ledger;
import at.jausi.account.AdminActionCoordinator.Mutation;
import at.jausi.account.AdminActionCoordinator.Observation;
import at.jausi.account.AdminActionCoordinator.Outcome;
import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AdminActionCoordinatorTest {
    private static final UUID OP = UUID.fromString("12345678-1234-4234-8234-123456789abc");
    private static final String BINDING = "a".repeat(64);
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);
    private static final Set<AppRole> MEMBER = Set.of(AppRole.USER);
    private static final Observation ALLOWED =
            new Observation(1, OWNER, 2, MEMBER, true, 2, BINDING);
    private static final Intent INTENT = new Intent(OP, 1, 2, BINDING, Action.SUSPEND, null);

    private final Ledger ledger = mock(Ledger.class);
    private final Authority authority = mock(Authority.class);
    private final Mutation mutation = mock(Mutation.class);
    private final AdminActionCoordinator coordinator =
            new AdminActionCoordinator(ledger, authority, mutation);

    @Test
    void commitsIntentAndRechecksAuthorityBeforeExternalWriteAndTerminalAppend() {
        when(authority.observe(1, 2)).thenReturn(ALLOWED);
        when(ledger.reserve(INTENT)).thenReturn(true);
        when(mutation.applyAndVerify(INTENT)).thenReturn(Outcome.SUCCESS);
        when(ledger.recordVerifiedResult(INTENT, Outcome.SUCCESS)).thenReturn(true);
        assertEquals(Result.COMPLETE, execute());
        var order = inOrder(authority, ledger, mutation);
        order.verify(authority).observe(1, 2);
        order.verify(ledger).reserve(INTENT);
        order.verify(authority).observe(1, 2);
        order.verify(mutation).applyAndVerify(INTENT);
        order.verify(ledger).recordVerifiedResult(INTENT, Outcome.SUCCESS);
        order.verifyNoMoreInteractions();
    }

    @Test
    void authoritativeDenialOrMalformedPreflightDoesNotReserveOrMutate() {
        when(authority.observe(1, 2))
                .thenReturn(
                        new Observation(1, MEMBER, 2, MEMBER, true, 2, BINDING),
                        new Observation(1, OWNER, 3, MEMBER, true, 2, BINDING),
                        null);
        assertEquals(Result.DENIED, execute());
        assertEquals(Result.UNAVAILABLE, execute());
        assertEquals(Result.UNAVAILABLE, execute());
        verifyNoInteractions(ledger, mutation);
    }

    @Test
    void busyOrAmbiguousReservationNeverDispatches() {
        when(authority.observe(1, 2)).thenReturn(ALLOWED);
        when(ledger.reserve(INTENT)).thenReturn(false).thenThrow(new IllegalStateException());
        assertEquals(Result.BUSY, execute());
        assertEquals(Result.PENDING, execute());
        verifyNoInteractions(mutation);
        verify(ledger, never()).recordVerifiedResult(any(), any());
    }

    @Test
    void changedBindingAfterReservationProvesNoExternalWriteAndClosesAsFailure() {
        when(authority.observe(1, 2))
                .thenReturn(ALLOWED, new Observation(1, OWNER, 2, MEMBER, true, 2, "b".repeat(64)));
        when(ledger.reserve(INTENT)).thenReturn(true);
        when(ledger.recordVerifiedResult(INTENT, Outcome.CONFIRMED_FAILURE)).thenReturn(true);
        assertEquals(Result.DENIED, execute());
        verifyNoInteractions(mutation);
        verify(ledger).recordVerifiedResult(INTENT, Outcome.CONFIRMED_FAILURE);
    }

    @Test
    void revokedActorAfterReservationIsRecheckedBeforeDispatch() {
        when(authority.observe(1, 2))
                .thenReturn(ALLOWED, new Observation(1, MEMBER, 2, MEMBER, true, 2, BINDING));
        when(ledger.reserve(INTENT)).thenReturn(true);
        when(ledger.recordVerifiedResult(INTENT, Outcome.CONFIRMED_FAILURE)).thenReturn(true);
        assertEquals(Result.DENIED, execute());
        verifyNoInteractions(mutation);
        verify(ledger).recordVerifiedResult(INTENT, Outcome.CONFIRMED_FAILURE);
    }

    @Test
    void unavailableSecondObservationLeavesReservationPendingWithoutDispatch() {
        when(authority.observe(1, 2)).thenReturn(ALLOWED).thenThrow(new IllegalStateException());
        when(ledger.reserve(INTENT)).thenReturn(true);
        assertEquals(Result.PENDING, execute());
        verifyNoInteractions(mutation);
        verify(ledger, never()).recordVerifiedResult(any(), any());
    }

    @Test
    void unknownExternalOutcomeNeverAppendsResultOrRetries() {
        when(authority.observe(1, 2)).thenReturn(ALLOWED);
        when(ledger.reserve(INTENT)).thenReturn(true);
        when(mutation.applyAndVerify(INTENT)).thenReturn(Outcome.UNKNOWN);
        assertEquals(Result.PENDING, execute());
        verify(mutation).applyAndVerify(INTENT);
        verify(ledger, never()).recordVerifiedResult(any(), any());
    }

    @Test
    void successfulExternalWriteWithoutConfirmedTerminalCommitRemainsPending() {
        when(authority.observe(1, 2)).thenReturn(ALLOWED);
        when(ledger.reserve(INTENT)).thenReturn(true);
        when(mutation.applyAndVerify(INTENT)).thenReturn(Outcome.SUCCESS);
        when(ledger.recordVerifiedResult(INTENT, Outcome.SUCCESS)).thenReturn(false);
        assertEquals(Result.PENDING, execute());
        verify(mutation).applyAndVerify(INTENT);
        verify(ledger).recordVerifiedResult(INTENT, Outcome.SUCCESS);
    }

    @Test
    void confirmedNoEffectIsNotReportedAsSuccess() {
        when(authority.observe(1, 2)).thenReturn(ALLOWED);
        when(ledger.reserve(INTENT)).thenReturn(true);
        when(mutation.applyAndVerify(INTENT)).thenReturn(Outcome.CONFIRMED_FAILURE);
        when(ledger.recordVerifiedResult(INTENT, Outcome.CONFIRMED_FAILURE)).thenReturn(true);
        assertEquals(Result.CONFIRMED_FAILURE, execute());
        verify(mutation).applyAndVerify(INTENT);
        verify(ledger).recordVerifiedResult(INTENT, Outcome.CONFIRMED_FAILURE);
    }

    private Result execute() {
        return coordinator.execute(OP, 1, 2, Action.SUSPEND, null);
    }
}
