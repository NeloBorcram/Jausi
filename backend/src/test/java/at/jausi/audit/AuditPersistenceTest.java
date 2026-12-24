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

import java.time.Instant;
import java.util.Arrays;

/** Audit rows retain outcomes and stable IDs, cannot be edited or deleted via normal app DB use. */
@ApiTest
class AuditPersistenceTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuditService audit;
    @Autowired PlatformTransactionManager transactions;

    @Test
    void differentActorsSeeOnlyTheirOwnEventsWhenScoped() {
        long actor = accountId(TestAccount.register(port));
        long other = accountId(TestAccount.register(port));
        Instant before = Instant.now().minusSeconds(1);
        audit.append(actor, AuditAction.ROLE_CHANGE, other, AuditOutcome.SUCCESS);
        audit.append(actor, AuditAction.ACCOUNT_SUSPEND, other, AuditOutcome.FAILURE);
        audit.append(other, AuditAction.AUDIT_READ, null, AuditOutcome.DENIED);

        assertThat(audit.recentFor(actor))
                .hasSize(2)
                .allSatisfy(event -> {
                    assertThat(event.actorAccountId()).isEqualTo(actor);
                    assertThat(event.targetAccountId()).isEqualTo(other);
                    assertThat(event.occurredAt()).isAfterOrEqualTo(before);
                });
        assertThat(audit.recentFor(actor))
                .extracting(AuditEvent::outcome)
                .containsExactlyInAnyOrder(AuditOutcome.SUCCESS, AuditOutcome.FAILURE);
        assertThat(audit.recentFor(other)).hasSize(1);
        assertThat(audit.recentFor(other).getFirst().outcome()).isEqualTo(AuditOutcome.DENIED);
        assertThat(audit.recentAll())
                .anySatisfy(event -> assertThat(event.actorAccountId()).isEqualTo(other));
    }

    @Test
    void directoryReadAuditPersistsActorAndNoTargetOrSearchString() {
        long actor = accountId(TestAccount.register(port));
        audit.append(actor, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);

        assertThat(audit.recentFor(actor))
                .singleElement()
                .satisfies(event -> {
                    assertThat(event.actorAccountId()).isEqualTo(actor);
                    assertThat(event.targetAccountId()).isNull();
                    assertThat(event.action()).isEqualTo(AuditAction.USER_DIRECTORY_READ);
                    assertThat(event.outcome()).isEqualTo(AuditOutcome.SUCCESS);
                });
    }

    @Test
    void scopedReadsReturnOnlyLatestHundredRowsInStableOrder() {
        long actor = accountId(TestAccount.register(port));
        for (int i = 0; i < 105; i++) {
            audit.append(actor, AuditAction.ROLE_CHANGE, null, AuditOutcome.SUCCESS);
        }
        assertThat(audit.recentFor(actor)).hasSize(100);
        assertThat(audit.recentFor(actor))
                .extracting(AuditEvent::id)
                .isSortedAccordingTo(java.util.Comparator.reverseOrder());
        assertThat(audit.recentAll()).hasSizeLessThanOrEqualTo(100);
    }

    @Test
    void eventShapeContainsNoPasswordsTokensNamesEmailsOrFreeText() {
        assertThat(
                        Arrays.stream(AuditEvent.class.getRecordComponents())
                                .map(component -> component.getName()))
                .containsExactlyInAnyOrder(
                        "id",
                        "actorAccountId",
                        "targetAccountId",
                        "action",
                        "occurredAt",
                        "outcome");
    }

    @Test
    void ordinaryDatabaseRoleCannotEditOrDeleteAuditRows() {
        long actor = accountId(TestAccount.register(port));
        audit.append(actor, AuditAction.INVITATION_CREATE, null, AuditOutcome.SUCCESS);
        long id = audit.recentFor(actor).getFirst().id();

        assertThatThrownBy(() ->
                        jdbc.update("update audit_event set outcome = 'FAILURE' where id = ?", id))
                .isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbc.update("delete from audit_event where id = ?", id))
                .isInstanceOf(DataAccessException.class);
        assertThat(audit.recentFor(actor).getFirst().outcome()).isEqualTo(AuditOutcome.SUCCESS);
    }

    @Test
    void failedAuditAppendCannotCommitTheSurroundingChange() {
        long actor = accountId(TestAccount.register(port));
        String before =
                jdbc.queryForObject("select avatar from account where id = ?", String.class, actor);

        assertThatThrownBy(() ->
                        new TransactionTemplate(transactions)
                                .executeWithoutResult(status -> {
                                    jdbc.update(
                                            "update account set avatar = 'apfi' where id = ?",
                                            actor);
                                    // Invalid enumeration simulates a required audit append
                                    // failing. It must not be swallowed.
                                    audit.append(actor, null, actor, AuditOutcome.SUCCESS);
                                }))
                .isInstanceOf(RuntimeException.class);
        assertThat(
                        jdbc.queryForObject(
                                "select avatar from account where id = ?", String.class, actor))
                .isEqualTo(before);
    }

    private long accountId(TestAccount account) {
        return jdbc.queryForObject(
                "select id from account where email = ?", Long.class, account.email());
    }
}
