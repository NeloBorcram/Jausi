package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import at.jausi.support.ApiTest;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

@ApiTest
class AdminActionLedgerPersistenceTest {
    private static final String DIGEST = "a".repeat(64);

    @Autowired JdbcTemplate jdbc;
    @Autowired AdminActionLedgerRepository ledger;

    @Test
    void unknownOutcomeBlocksEveryNewOperationUntilAConfirmedResultExists() {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        try {
            intent(first, 101, 102, "SUSPEND", null, DIGEST);
            assertEquals(1, count("admin_action_pending", first));
            assertEquals(0, count("admin_action_result", first));
            assertThrows(
                    DataAccessException.class,
                    () -> intent(second, 101, 103, "RESUME", null, DIGEST));
            assertEquals(0, count("admin_action_intent", second));

            result(first, "CONFIRMED_FAILURE");
            assertEquals(0, count("admin_action_pending", first));
            assertEquals(1, count("admin_action_intent", first));
            assertEquals(1, count("admin_action_result", first));
            assertThrows(DataAccessException.class, () -> result(first, "SUCCESS"));

            intent(second, 101, 103, "RESUME", null, DIGEST);
            result(second, "SUCCESS");
            assertEquals(0, count("admin_action_pending", second));
        } finally {
            completeIfPending(first);
            completeIfPending(second);
        }
    }

    @Test
    void malformedIntentAndResultAreRejectedWithoutReservingSlot() {
        UUID op = UUID.randomUUID();
        assertThrows(
                DataAccessException.class, () -> intent(op, 101, 101, "SUSPEND", null, DIGEST));
        assertThrows(
                DataAccessException.class, () -> intent(op, 101, 102, "UNKNOWN", null, DIGEST));
        assertThrows(
                DataAccessException.class, () -> intent(op, 101, 102, "GRANT_ROLE", null, DIGEST));
        assertThrows(
                DataAccessException.class,
                () -> intent(op, 101, 102, "GRANT_ROLE", "USER", DIGEST));
        assertThrows(
                DataAccessException.class, () -> intent(op, 101, 102, "SUSPEND", "OWNER", DIGEST));
        assertThrows(
                DataAccessException.class,
                () -> intent(op, 101, 102, "SUSPEND", null, "A".repeat(64)));
        assertThrows(DataAccessException.class, () -> result(op, "SUCCESS"));
        assertEquals(0, count("admin_action_intent", op));
        assertEquals(0, count("admin_action_pending", op));
        try {
            intent(op, 101, 102, "GRANT_ROLE", "ADMIN", DIGEST);
            assertThrows(DataAccessException.class, () -> result(op, "UNKNOWN"));
            assertEquals(1, count("admin_action_pending", op));
        } finally {
            completeIfPending(op);
        }
    }

    @Test
    void persistentEvidenceAndPendingSlotCannotBeMutatedDirectly() {
        UUID op = UUID.randomUUID();
        try {
            intent(op, 101, 102, "SUSPEND", null, DIGEST);
            assertThrows(
                    DataAccessException.class,
                    () ->
                            jdbc.update(
                                    "update admin_action_intent set action='RESUME' where"
                                            + " operation_id=?",
                                    op));
            assertThrows(
                    DataAccessException.class,
                    () -> jdbc.update("delete from admin_action_intent where operation_id=?", op));
            assertThrows(
                    DataAccessException.class,
                    () -> jdbc.update("delete from admin_action_pending where operation_id=?", op));
            assertThrows(
                    DataAccessException.class,
                    () ->
                            jdbc.update(
                                    "update admin_action_pending set singleton=true where"
                                            + " operation_id=?",
                                    op));
            assertThrows(
                    DataAccessException.class, () -> jdbc.execute("truncate admin_action_pending"));
            assertEquals(1, count("admin_action_pending", op));
            result(op, "SUCCESS");
            assertThrows(
                    DataAccessException.class,
                    () ->
                            jdbc.update(
                                    "update admin_action_result set outcome='CONFIRMED_FAILURE'"
                                            + " where operation_id=?",
                                    op));
            assertThrows(
                    DataAccessException.class,
                    () -> jdbc.update("delete from admin_action_result where operation_id=?", op));
            assertThrows(
                    DataAccessException.class, () -> jdbc.execute("truncate admin_action_result"));
            assertThrows(
                    DataAccessException.class,
                    () -> jdbc.execute("truncate admin_action_intent cascade"));
            assertThrows(
                    DataAccessException.class,
                    () ->
                            jdbc.update(
                                    "insert into admin_action_pending(singleton, operation_id)"
                                            + " values(true,?)",
                                    op));
            assertEquals(1, count("admin_action_intent", op));
            assertEquals(1, count("admin_action_result", op));
            assertEquals(0, count("admin_action_pending", op));
        } finally {
            completeIfPending(op);
        }
    }

    @Test
    void repositoryAppendsAreCommittedBeforePendingRestrictionsAreRead() {
        UUID suspension = UUID.randomUUID();
        UUID resume = UUID.randomUUID();
        UUID revoke = UUID.randomUUID();
        try {
            assertEquals(1, ledger.recordIntent(suspension, 101, 102, "SUSPEND", null, DIGEST));
            assertTrue(ledger.isPending(suspension));
            assertEquals(1, count("admin_action_intent", suspension));
            assertTrue(ledger.hasPendingRestriction(102));
            assertEquals(false, ledger.hasPendingRestriction(101));
            assertEquals(false, ledger.hasPendingRestriction(103));
            assertEquals(1, ledger.recordVerifiedResult(suspension, "CONFIRMED_FAILURE"));
            assertEquals(false, ledger.isPending(suspension));
            assertEquals(false, ledger.hasPendingRestriction(102));

            assertEquals(1, ledger.recordIntent(resume, 101, 102, "RESUME", null, DIGEST));
            assertEquals(false, ledger.hasPendingRestriction(102));
            assertEquals(1, ledger.recordVerifiedResult(resume, "SUCCESS"));

            assertEquals(1, ledger.recordIntent(revoke, 101, 102, "REVOKE_ROLE", "ADMIN", DIGEST));
            assertTrue(ledger.hasPendingRestriction(102));
            assertEquals(false, ledger.hasPendingRestriction(101));
            assertEquals(false, ledger.hasPendingRestriction(103));
            assertEquals(1, ledger.recordVerifiedResult(revoke, "SUCCESS"));
            assertEquals(false, ledger.hasPendingRestriction(102));
        } finally {
            completeIfPending(suspension);
            completeIfPending(resume);
            completeIfPending(revoke);
        }
    }

    @Test
    void pendingAccessChangesVetoOnlyTheirTargetBeforeAConfirmedResult() {
        for (String action :
                new String[] {
                    "SUSPEND",
                    "RESUME",
                    "GRANT_ROLE",
                    "REVOKE_ROLE",
                    "SEND_VERIFICATION_EMAIL",
                    "SEND_PASSWORD_RESET"
                }) {
            boolean accessChanging = !action.startsWith("SEND_");
            boolean roleChange = action.endsWith("_ROLE");
            for (String outcome : new String[] {"SUCCESS", "CONFIRMED_FAILURE"}) {
                UUID operation = UUID.randomUUID();
                try {
                    assertEquals(
                            1,
                            ledger.recordIntent(
                                    operation,
                                    101,
                                    102,
                                    action,
                                    roleChange ? "ADMIN" : null,
                                    DIGEST));
                    assertEquals(accessChanging, ledger.hasPendingAccessChange(102), action);
                    assertEquals(false, ledger.hasPendingAccessChange(101));
                    assertEquals(false, ledger.hasPendingAccessChange(103));
                    assertEquals(1, ledger.recordVerifiedResult(operation, outcome));
                    assertEquals(false, ledger.hasPendingAccessChange(102), action + " " + outcome);
                } finally {
                    completeIfPending(operation);
                }
            }
        }
        assertEquals(false, ledger.hasPendingAccessChange(104));
    }

    @Test
    void exactPendingIntentPredicateBindsAllFieldsAndTerminalEventsCannotBeReplayed() {
        var adapter = new AdminActionLedgerAdapter(ledger);
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        var operation =
                new AdminActionCoordinator.Intent(
                        first, 101, 102, DIGEST, AdminActionPolicy.Action.SUSPEND, null);
        var other =
                new AdminActionCoordinator.Intent(
                        second,
                        101,
                        103,
                        DIGEST,
                        AdminActionPolicy.Action.GRANT_ROLE,
                        AppRole.ADMIN);
        try {
            assertTrue(adapter.reserve(operation));
            assertTrue(ledger.hasIntent(first));
            assertEquals(false, ledger.hasIntent(second));
            assertTrue(ledger.matchesPendingIntent(first, 101, 102, "SUSPEND", null, DIGEST));
            assertEquals(
                    false, ledger.matchesPendingIntent(first, 999, 102, "SUSPEND", null, DIGEST));
            assertEquals(
                    false, ledger.matchesPendingIntent(first, 101, 999, "SUSPEND", null, DIGEST));
            assertEquals(
                    false, ledger.matchesPendingIntent(first, 101, 102, "RESUME", null, DIGEST));
            assertEquals(
                    false,
                    ledger.matchesPendingIntent(first, 101, 102, "SUSPEND", "OWNER", DIGEST));
            assertEquals(
                    false,
                    ledger.matchesPendingIntent(first, 101, 102, "SUSPEND", null, "b".repeat(64)));
            assertEquals(false, adapter.reserve(other));
            assertThrows(IllegalStateException.class, () -> adapter.reserve(operation));
            assertTrue(
                    adapter.recordVerifiedResult(
                            operation, AdminActionCoordinator.Outcome.CONFIRMED_FAILURE));
            assertTrue(ledger.hasIntent(first));
            assertEquals(
                    false, ledger.matchesPendingIntent(first, 101, 102, "SUSPEND", null, DIGEST));
            assertThrows(IllegalStateException.class, () -> adapter.reserve(operation));
            assertTrue(adapter.reserve(other));
            assertTrue(
                    ledger.matchesPendingIntent(second, 101, 103, "GRANT_ROLE", "ADMIN", DIGEST));
            assertEquals(
                    false,
                    ledger.matchesPendingIntent(second, 101, 103, "GRANT_ROLE", null, DIGEST));
            assertTrue(adapter.recordVerifiedResult(other, AdminActionCoordinator.Outcome.SUCCESS));
        } finally {
            completeIfPending(first);
            completeIfPending(second);
        }
    }

    @Test
    void pendingDiagnosticReadsOneSnapshotWithoutReleasingTheReservation() {
        var reader = new PendingAdminOperationReader(ledger);
        UUID op = UUID.randomUUID();
        try {
            assertTrue(reader.read().isEmpty());
            assertEquals(1, ledger.recordIntent(op, 101, 102, "GRANT_ROLE", "ADMIN", DIGEST));
            var pending = reader.read().orElseThrow();
            assertEquals(op, pending.operationId());
            assertEquals(101, pending.actorId());
            assertEquals(102, pending.targetId());
            assertEquals(AdminActionPolicy.Action.GRANT_ROLE, pending.action());
            assertEquals(AppRole.ADMIN, pending.role());
            assertTrue(pending.occurredAt().isAfter(Instant.EPOCH));
            assertEquals(pending, reader.read().orElseThrow());
            assertEquals(0, count("admin_action_result", op));
            assertEquals(1, count("admin_action_pending", op));
            assertEquals(1, ledger.recordVerifiedResult(op, "SUCCESS"));
            assertTrue(reader.read().isEmpty());
            assertEquals(1, count("admin_action_intent", op));
            assertEquals(1, count("admin_action_result", op));
        } finally {
            completeIfPending(op);
        }
    }

    @Test
    void simultaneousIntentsCannotBothReserveTheGlobalSlot() throws Exception {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        var pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch start = new CountDownLatch(1);
            var one = pool.submit(() -> tryIntent(start, first, 102));
            var two = pool.submit(() -> tryIntent(start, second, 103));
            start.countDown();
            boolean firstWon = one.get(20, TimeUnit.SECONDS);
            boolean secondWon = two.get(20, TimeUnit.SECONDS);
            assertTrue(firstWon ^ secondWon);
            assertEquals(
                    1,
                    count("admin_action_pending", first) + count("admin_action_pending", second));
            assertEquals(
                    1, count("admin_action_intent", first) + count("admin_action_intent", second));
        } finally {
            pool.shutdownNow();
            completeIfPending(first);
            completeIfPending(second);
        }
    }

    private boolean tryIntent(CountDownLatch start, UUID op, long target)
            throws InterruptedException {
        start.await();
        try {
            intent(op, 101, target, "SUSPEND", null, DIGEST);
            return true;
        } catch (DataAccessException rejected) {
            return false;
        }
    }

    private void intent(
            UUID op, long actor, long target, String action, String role, String digest) {
        jdbc.update(
                "insert into"
                        + " admin_action_intent(operation_id,actor_account_id,target_account_id,action,target_role,target_binding_digest)"
                        + " values(?,?,?,?,?,?)",
                op,
                actor,
                target,
                action,
                role,
                digest);
    }

    private void result(UUID op, String outcome) {
        jdbc.update(
                "insert into admin_action_result(operation_id,outcome) values(?,?)", op, outcome);
    }

    private int count(String table, UUID op) {
        return jdbc.queryForObject(
                "select count(*) from " + table + " where operation_id=?", Integer.class, op);
    }

    private void completeIfPending(UUID op) {
        if (count("admin_action_pending", op) == 1) result(op, "CONFIRMED_FAILURE");
    }
}
