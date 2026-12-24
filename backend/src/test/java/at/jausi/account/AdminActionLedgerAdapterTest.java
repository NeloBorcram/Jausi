package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionCoordinator.Intent;
import at.jausi.account.AdminActionCoordinator.Outcome;
import at.jausi.account.AdminActionPolicy.Action;
import java.sql.SQLException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

class AdminActionLedgerAdapterTest {
    private static final UUID ID = UUID.fromString("12345678-1234-4234-8234-123456789abc");
    private static final String BINDING = "a".repeat(64);
    private static final Intent SUSPEND = new Intent(ID, 1, 2, BINDING, Action.SUSPEND, null);
    private static final Intent GRANT =
            new Intent(ID, 1, 2, BINDING, Action.GRANT_ROLE, AppRole.ADMIN);
    private final AdminActionLedgerRepository repository = mock(AdminActionLedgerRepository.class);
    private final AdminActionLedgerAdapter adapter = new AdminActionLedgerAdapter(repository);

    @Test
    void reserveRequiresExactlyOneDurablyInsertedIntent() {
        when(repository.recordIntent(ID, 1, 2, "SUSPEND", null, BINDING)).thenReturn(1);
        assertTrue(adapter.reserve(SUSPEND));
        verify(repository).recordIntent(ID, 1, 2, "SUSPEND", null, BINDING);
        verifyNoMoreInteractions(repository);
    }

    @Test
    void busyRequiresConfirmedUniqueConflictAndNoPriorIntentWithSameId() {
        when(repository.recordIntent(ID, 1, 2, "GRANT_ROLE", "ADMIN", BINDING))
                .thenThrow(
                        new DataIntegrityViolationException(
                                "database details", new SQLException("details", "23505")));
        when(repository.hasIntent(ID)).thenReturn(false);
        assertFalse(adapter.reserve(GRANT));
        when(repository.hasIntent(ID)).thenReturn(true, null);
        assertUnavailable(() -> adapter.reserve(GRANT));
        assertUnavailable(() -> adapter.reserve(GRANT));
    }

    @Test
    void unavailableOrUnexpectedInsertNeverClaimsConfirmedBusy() {
        when(repository.recordIntent(ID, 1, 2, "SUSPEND", null, BINDING))
                .thenReturn(0, 2)
                .thenThrow(
                        new DataIntegrityViolationException(
                                "database details", new SQLException("details", "23503")));
        assertUnavailable(() -> adapter.reserve(SUSPEND));
        assertUnavailable(() -> adapter.reserve(SUSPEND));
        assertUnavailable(() -> adapter.reserve(SUSPEND));
    }

    @Test
    void verifiedResultMustBeForExactPendingIntentAndDurablyInsertedOnce() {
        when(repository.matchesPendingIntent(ID, 1, 2, "GRANT_ROLE", "ADMIN", BINDING))
                .thenReturn(true);
        when(repository.recordVerifiedResult(ID, "SUCCESS")).thenReturn(1);
        assertTrue(adapter.recordVerifiedResult(GRANT, Outcome.SUCCESS));
        verify(repository).matchesPendingIntent(ID, 1, 2, "GRANT_ROLE", "ADMIN", BINDING);
        verify(repository).recordVerifiedResult(ID, "SUCCESS");
        verifyNoMoreInteractions(repository);
    }

    @Test
    void doesNotReleaseOtherIntentMismatchedBindingOrNonPendingOperation() {
        when(repository.matchesPendingIntent(ID, 1, 2, "SUSPEND", null, BINDING)).thenReturn(false);
        assertFalse(adapter.recordVerifiedResult(SUSPEND, Outcome.CONFIRMED_FAILURE));
        verify(repository).matchesPendingIntent(ID, 1, 2, "SUSPEND", null, BINDING);
        verifyNoMoreInteractions(repository);
    }

    @Test
    void resultFailureOrUncertainQueryDoesNotReportCompletion() {
        when(repository.matchesPendingIntent(ID, 1, 2, "SUSPEND", null, BINDING))
                .thenReturn(null, true, true);
        when(repository.recordVerifiedResult(ID, "CONFIRMED_FAILURE"))
                .thenReturn(0)
                .thenThrow(new IllegalStateException("database details"));
        assertUnavailable(() -> adapter.recordVerifiedResult(SUSPEND, Outcome.CONFIRMED_FAILURE));
        assertUnavailable(() -> adapter.recordVerifiedResult(SUSPEND, Outcome.CONFIRMED_FAILURE));
        assertUnavailable(() -> adapter.recordVerifiedResult(SUSPEND, Outcome.CONFIRMED_FAILURE));
    }

    @Test
    void malformedIntentAndUnknownOutcomeNeverTouchLedger() {
        for (Intent invalid :
                new Intent[] {
                    null,
                    new Intent(null, 1, 2, BINDING, Action.SUSPEND, null),
                    new Intent(ID, 1, 1, BINDING, Action.SUSPEND, null),
                    new Intent(ID, 1, 2, "invalid", Action.SUSPEND, null),
                    new Intent(ID, 1, 2, BINDING, Action.SUSPEND, AppRole.OWNER),
                    new Intent(ID, 1, 2, BINDING, Action.GRANT_ROLE, AppRole.USER),
                    new Intent(ID, 1, 2, BINDING, Action.REVOKE_ROLE, null)
                }) {
            assertUnavailable(() -> adapter.reserve(invalid));
            assertUnavailable(() -> adapter.recordVerifiedResult(invalid, Outcome.SUCCESS));
        }
        assertUnavailable(() -> adapter.recordVerifiedResult(SUSPEND, Outcome.UNKNOWN));
        assertUnavailable(() -> adapter.recordVerifiedResult(SUSPEND, null));
        verifyNoInteractions(repository);
    }

    private static void assertUnavailable(org.junit.jupiter.api.function.Executable action) {
        var failure = assertThrows(IllegalStateException.class, action);
        assertEquals("Administrative operation ledger unavailable", failure.getMessage());
        assertEquals(null, failure.getCause());
    }
}
