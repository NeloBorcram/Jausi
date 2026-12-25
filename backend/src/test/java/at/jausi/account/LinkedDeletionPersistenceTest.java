package at.jausi.account;

import static org.assertj.core.api.Assertions.*;

import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

@ApiTest
class LinkedDeletionPersistenceTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired LinkedDeletionStore store;
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";

    @Test
    void committedIntentBlocksAccessAndPreventsIdentityResurrectionAfterCompletion() {
        var account = TestAccount.register(port);
        Long id =
                jdbc.queryForObject(
                        "select id from account where email = ?", Long.class, account.email());
        String subject = "deletion-" + id;
        jdbc.update(
                "update account set password_hash=null, oidc_issuer=?, oidc_subject=? where id=?",
                ISSUER,
                subject,
                id);
        var target = store.begin(id, ISSUER, subject).orElseThrow();
        assertThat(store.isPending(id)).isTrue();
        assertThat(store.isRetired(ISSUER, subject)).isTrue();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from linked_account_deletion where account_id=?",
                                Integer.class,
                                id))
                .isEqualTo(1);
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into admin_action_intent(operation_id,actor_account_id,target_account_id,action,target_binding_digest) values (?,1,2,'SUSPEND',?)",
                                java.util.UUID.randomUUID(),
                                "a".repeat(64)))
                .isInstanceOf(RuntimeException.class);
        store.complete(target);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account where id=?", Integer.class, id))
                .isZero();
        assertThat(store.isRetired(ISSUER, subject)).isTrue();
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into account(email,password_hash,oidc_issuer,oidc_subject) values (?,null,?,?)",
                                account.email(),
                                ISSUER,
                                subject))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void completedLinkedDeletionRetainsEmailAgainstDifferentIdentityAndOldClients() {
        var account = TestAccount.register(port);
        Long id =
                jdbc.queryForObject(
                        "select id from account where email=?", Long.class, account.email());
        String subject = "retained-email-" + id;
        jdbc.update(
                "update account set password_hash=null, oidc_issuer=?, oidc_subject=? where id=?",
                ISSUER,
                subject,
                id);
        var target = store.begin(id, ISSUER, subject).orElseThrow();
        store.complete(target);
        assertThat(
                        jdbc.queryForObject(
                                "select retired_at is not null from account_email_claim where email_digest=sha256(convert_to(?, 'UTF8'))",
                                Boolean.class,
                                account.email()))
                .isTrue();
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into account(email,password_hash,oidc_issuer,oidc_subject) values (?,null,?,?)",
                                account.email(),
                                ISSUER,
                                "different-identity-" + id))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into account(email,password_hash) values (?,?)",
                                account.email(),
                                "synthetic-hash"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void legacyDeletionWithoutPendingIdentityRequestKeepsExistingEmailReuseContract() {
        var account = TestAccount.register(port);
        jdbc.update("delete from account where email=?", account.email());
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account_email_claim where email_digest=sha256(convert_to(?, 'UTF8'))",
                                Integer.class,
                                account.email()))
                .isZero();
    }

    @Test
    void wrongBindingCannotReserveOrDeleteAnAccount() {
        var account = TestAccount.register(port);
        Long id =
                jdbc.queryForObject(
                        "select id from account where email=?", Long.class, account.email());
        assertThat(store.begin(id, ISSUER, "another-subject")).isEmpty();
        assertThat(store.isPending(id)).isFalse();
        assertThat(account.client().get("/api/session").status()).isEqualTo(200);
    }
}
