package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionPolicy.Action;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PendingAdminOperationReaderTest {
    private static final UUID OP = UUID.fromString("12345678-1234-4234-8234-123456789abc");
    private static final long CREATED = 1767225600000L;
    private final AdminActionLedgerRepository ledger = mock(AdminActionLedgerRepository.class);
    private final PendingAdminOperationRow row = mock(PendingAdminOperationRow.class);
    private final PendingAdminOperationReader reader = new PendingAdminOperationReader(ledger);

    @Test
    void emptySlotIsNotCachedAndPendingSnapshotContainsOnlyTechnicalMetadata() {
        ready("GRANT_ROLE", "ADMIN");
        when(ledger.pendingOperations()).thenReturn(List.of(), List.of(row), List.of());
        assertTrue(reader.read().isEmpty());
        var pending = reader.read().orElseThrow();
        assertEquals(OP, pending.operationId());
        assertEquals(101, pending.actorId());
        assertEquals(102, pending.targetId());
        assertEquals(Action.GRANT_ROLE, pending.action());
        assertEquals(AppRole.ADMIN, pending.role());
        assertEquals(Instant.ofEpochMilli(CREATED), pending.occurredAt());
        assertEquals("Pending[redacted]", pending.toString());
        assertTrue(reader.read().isEmpty());
        verify(ledger, times(3)).pendingOperations();
        verifyNoMoreInteractions(ledger);
    }

    @Test
    void recognizesAllApprovedActionsWithoutInterpretingAnOutcome() {
        for (Action action : Action.values()) {
            String role =
                    action == Action.GRANT_ROLE || action == Action.REVOKE_ROLE ? "OWNER" : null;
            ready(action.name(), role);
            var pending = reader.read().orElseThrow();
            assertEquals(action, pending.action());
            assertEquals(role == null ? null : AppRole.OWNER, pending.role());
        }
        verify(ledger, times(Action.values().length)).pendingOperations();
        verifyNoMoreInteractions(ledger);
    }

    @Test
    void nullOrMultipleRowsAreAnUnavailableDiagnosticNotAnEmptySlot() {
        ready("SUSPEND", null);
        when(ledger.pendingOperations()).thenReturn(null);
        unavailable();
        when(ledger.pendingOperations()).thenReturn(List.of(row, row));
        unavailable();
    }

    @Test
    void invalidActionOrRoleNeverProducesAUsableSnapshot() {
        ready("unknown", null);
        unavailable();
        ready("SUSPEND", "OWNER");
        unavailable();
        ready("GRANT_ROLE", null);
        unavailable();
        ready("GRANT_ROLE", "USER");
        unavailable();
        ready("REVOKE_ROLE", "not-a-role");
        unavailable();
    }

    @Test
    void malformedIdentityOrMissingTimestampIsNotAnEmptySlot() {
        ready("SUSPEND", null);
        when(row.getOperationId()).thenReturn(null);
        unavailable();
        ready("SUSPEND", null);
        when(row.getActorId()).thenReturn(0L);
        unavailable();
        ready("SUSPEND", null);
        when(row.getTargetId()).thenReturn(101L);
        unavailable();
        ready("SUSPEND", null);
        when(row.getOccurredAtMillis()).thenReturn(null);
        unavailable();
    }

    @Test
    void aTerminalEventAlongsidePendingOrUnknownResultStateIsAnInvariantFailure() {
        ready("SUSPEND", null);
        when(row.getResultPresent()).thenReturn(true);
        unavailable();
        when(row.getResultPresent()).thenReturn(null);
        unavailable();
    }

    @Test
    void failedReadNeverSurfacesProviderDetailsOrAppendsAResult() {
        when(ledger.pendingOperations())
                .thenThrow(new IllegalStateException("synthetic private detail"));
        var failure = assertThrows(IllegalStateException.class, reader::read);
        assertEquals("Administrative pending state unavailable", failure.getMessage());
        assertFalse(failure.toString().contains("synthetic private detail"));
        verify(ledger).pendingOperations();
        verifyNoMoreInteractions(ledger);
    }

    private void ready(String action, String role) {
        when(ledger.pendingOperations()).thenReturn(List.of(row));
        when(row.getOperationId()).thenReturn(OP);
        when(row.getActorId()).thenReturn(101L);
        when(row.getTargetId()).thenReturn(102L);
        when(row.getAction()).thenReturn(action);
        when(row.getTargetRole()).thenReturn(role);
        when(row.getOccurredAtMillis()).thenReturn(CREATED);
        when(row.getResultPresent()).thenReturn(false);
    }

    private void unavailable() {
        assertEquals(
                "Administrative pending state unavailable",
                assertThrows(IllegalStateException.class, reader::read).getMessage());
    }
}
