package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;

/** Database safety and rollback guard for the old email used by N-1 offline clients. */
@ApiTest
class IdentityReplacementPersistenceTest {
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final long RICE = 108;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired IdentityAccountService identities;

    @Test
    void occupiedAddressLeavesBothAccountsIntactAndAllowsCorrectedTransfer() {
        TestAccount legacy = TestAccount.register(port);
        TestAccount other = TestAccount.register(port);
        long id =
                jdbc.queryForObject(
                        "select id from account where email = ?", Long.class, legacy.email());
        long recipe =
                jdbc.queryForObject(
                        "insert into recipe (account_id, name, normalized_name, instructions) values (?, 'Rice', 'rice', 'Cook') returning id",
                        Long.class,
                        id);
        assertThat(legacy.client().put("/api/pantry/" + RICE, null).status()).isEqualTo(200);
        String subject = UUID.randomUUID().toString();

        assertThatThrownBy(() ->
                        identities.resolve(ISSUER, subject, other.email(), true, id, other.email()))
                .isInstanceOf(OAuth2AuthenticationException.class);
        for (TestAccount owner : java.util.List.of(legacy, other)) {
            assertThat(
                            new ApiClient(port)
                                    .post(
                                            "/api/session",
                                            credentials(owner.email(), owner.password()))
                                    .status())
                    .isEqualTo(200);
        }
        String corrected = "corrected-" + UUID.randomUUID() + "@example.org";
        assertThat(identities.resolve(ISSUER, subject, corrected, true, id, corrected).getId())
                .isEqualTo(id);
        assertThat(
                        jdbc.queryForObject(
                                "select r.account_id from recipe r join pantry_item p on p.account_id = r.account_id where r.id = ? and p.ingredient_id = ?",
                                Long.class,
                                recipe,
                                RICE))
                .isEqualTo(id);
        assertThat(other.client().get("/api/session").status()).isEqualTo(200);
    }

    @Test
    void replacementRetainsBusinessDataAndOldEmailCannotBeReused() {
        TestAccount legacy = TestAccount.register(port);
        assertThat(legacy.client().put("/api/pantry/" + RICE, null).status()).isEqualTo(200);
        long accountId =
                jdbc.queryForObject(
                        "select id from account where email = ?", Long.class, legacy.email());
        String replacement = "replacement-" + UUID.randomUUID() + "@example.org";
        String subject = UUID.randomUUID().toString();

        Account migrated =
                identities.resolve(ISSUER, subject, replacement, true, accountId, replacement);

        assertThat(migrated.getId()).isEqualTo(accountId);
        assertThat(migrated.getEmail()).isEqualTo(replacement);
        assertThat(migrated.getPasswordHash()).isNull();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from pantry_item where account_id = ? and ingredient_id = ?",
                                Long.class,
                                accountId,
                                RICE))
                .isEqualTo(1L);
        assertThat(legacy.client().get("/api/session").status()).isEqualTo(401);
        assertThat(
                        new ApiClient(port)
                                .post(
                                        "/api/session",
                                        credentials(legacy.email(), legacy.password()))
                                .status())
                .isEqualTo(401);

        // These are N-1 cache keys; allowing another account to claim one would expose old cached
        // data to that account. The database guard must also reject the old app's plain INSERT.
        assertThat(
                        new ApiClient(port)
                                .post(
                                        "/api/account",
                                        credentials(legacy.email(), legacy.password()))
                                .status())
                .isEqualTo(409);
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into account (email, password_hash) values (?, ?)",
                                legacy.email(),
                                "test-hash"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() ->
                        identities.resolve(
                                ISSUER, UUID.randomUUID().toString(), legacy.email(), true, null))
                .isInstanceOfAny(
                        OAuth2AuthenticationException.class, DataIntegrityViolationException.class);
        assertThat(identities.resolve(ISSUER, subject, replacement, true, null).getId())
                .isEqualTo(accountId);
    }

    @Test
    void concurrentLegacyRegistrationCannotReclaimReplacedAddress() throws Exception {
        TestAccount legacy = TestAccount.register(port);
        long accountId =
                jdbc.queryForObject(
                        "select id from account where email = ?", Long.class, legacy.email());
        String replacement = "replacement-" + UUID.randomUUID() + "@example.org";
        CountDownLatch start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var migration =
                    workers.submit(() -> {
                        assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                        return identities.resolve(
                                ISSUER,
                                UUID.randomUUID().toString(),
                                replacement,
                                true,
                                accountId,
                                replacement);
                    });
            var registration =
                    workers.submit(() -> {
                        assertThat(start.await(10, TimeUnit.SECONDS)).isTrue();
                        return new ApiClient(port)
                                .post(
                                        "/api/account",
                                        credentials(legacy.email(), legacy.password()))
                                .status();
                    });
            start.countDown();
            assertThat(migration.get(30, TimeUnit.SECONDS).getId()).isEqualTo(accountId);
            assertThat(registration.get(30, TimeUnit.SECONDS)).isEqualTo(409);
        }
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account where email = ?",
                                Long.class,
                                legacy.email()))
                .isZero();
    }
}
