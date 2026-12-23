package at.jausi.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Database-origin constraint failure and statement-level TRUNCATE guard. */
@ApiTest
class AuditDatabaseFailureTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuditService audit;
    @Autowired PlatformTransactionManager transactions;

    @Test
    void databaseConstraintFailureRollsBackSurroundingMutation() {
        long actor = accountId(TestAccount.register(port));
        String before =
                jdbc.queryForObject("select avatar from account where id = ?", String.class, actor);

        assertThatThrownBy(() ->
                        new TransactionTemplate(transactions)
                                .executeWithoutResult(status -> {
                                    jdbc.update(
                                            "update account set avatar = 'apfi' where id = ?",
                                            actor);
                                    // The actor ID violates the storage CHECK constraint, not Java
                                    // input validation.
                                    audit.append(
                                            0,
                                            AuditAction.ROLE_CHANGE,
                                            actor,
                                            AuditOutcome.SUCCESS);
                                }))
                .isInstanceOf(DataAccessException.class);

        assertThat(
                        jdbc.queryForObject(
                                "select avatar from account where id = ?", String.class, actor))
                .isEqualTo(before);
    }

    @Test
    void truncateGuardRejectsEvenAStatementWithoutWhereClause() {
        long actor = accountId(TestAccount.register(port));
        audit.append(actor, AuditAction.INVITATION_CREATE, null, AuditOutcome.SUCCESS);

        assertThatThrownBy(() ->
                        new TransactionTemplate(transactions)
                                .executeWithoutResult(status -> {
                                    // A missing trigger must still never destroy other test
                                    // fixtures.
                                    status.setRollbackOnly();
                                    jdbc.execute("truncate table audit_event");
                                }))
                .isInstanceOf(DataAccessException.class);

        assertThat(audit.recentFor(actor)).hasSize(1);
    }

    private long accountId(TestAccount account) {
        return jdbc.queryForObject(
                "select id from account where email = ?", Long.class, account.email());
    }
}
