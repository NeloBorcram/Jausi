package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.TestcontainersConfiguration;
import at.jausi.account.Account;
import at.jausi.account.AccountRepository;
import at.jausi.web.ApiException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** The additive migration and the module-owned store, on real PostgreSQL in CI. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ExperiencePathsPersistenceTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired ExperienceFlagStore store;
    @Autowired AccountRepository accounts;

    @Test
    void migrationSeedsOnlyTheFixedRegistryAndRejectsAnUnregisteredKey() {
        assertThat(jdbc.queryForList("select feature_key from experience_flag", String.class))
                .containsExactlyInAnyOrder(
                        "preference-wizard",
                        "starter-catalog",
                        "starter-variants",
                        "starter-pantry-matching",
                        "pantry-quick-start",
                        "shopping-list",
                        "shopping-guest",
                        "household");
        for (String key : ExperienceFlagBoundary.PATH_KEYS) {
            assertThat(store.read(key))
                    .isEqualTo(
                            new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 0, null));
        }
        assertThatThrownBy(() ->
                        jdbc.update(
                                """
                                insert into experience_flag (feature_key, audience, revision)
                                values ('admin-console', 'ALL', 0)
                                """))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void changedPathKeepsServerActivationBoundaryAndRevisionCheckedHistory() {
        long oldAccount = createAccount();
        // Deterministic older cohort, while retaining the server as the source of the timestamp.
        jdbc.update(
                """
                update account set created_at = clock_timestamp() - interval '1 day'
                where id = ?
                """,
                oldAccount);
        assertThat(store.createdAt(oldAccount)).isNotNull();

        String key = "starter-pantry-matching";
        var activated = store.change(key, ExperienceAudience.NEW, 0, oldAccount);
        assertThat(activated.audience()).isEqualTo(ExperienceAudience.NEW);
        assertThat(activated.revision()).isEqualTo(1);
        assertThat(activated.enabledAt()).isNotNull();
        assertThat(
                        ExperienceAudience.NEW.includes(
                                store.createdAt(oldAccount), activated.enabledAt()))
                .isFalse();

        long newAccount = createAccount();
        assertThat(store.createdAt(newAccount)).isNotNull();
        assertThat(
                        ExperienceAudience.NEW.includes(
                                store.createdAt(newAccount), activated.enabledAt()))
                .isTrue();

        var same = store.change(key, ExperienceAudience.NEW, 1, oldAccount);
        assertThat(same.revision()).isEqualTo(2);
        assertThat(same.enabledAt()).isEqualTo(activated.enabledAt());
        var hidden = store.change(key, ExperienceAudience.NONE, 2, oldAccount);
        assertThat(hidden.revision()).isEqualTo(3);
        assertThat(hidden.enabledAt()).isNull();
        assertThat(store.read("starter-variants").audience()).isEqualTo(ExperienceAudience.NONE);
        assertThat(store.read("starter-variants").revision()).isZero();

        assertThat(
                        jdbc.queryForList(
                                """
                                select revision from experience_flag_change
                                where feature_key = ? order by revision
                                """,
                                Long.class,
                                key))
                .containsExactly(1L, 2L, 3L);
        assertThat(
                        jdbc.queryForList(
                                """
                                select audience from experience_flag_change
                                where feature_key = ? order by revision
                                """,
                                String.class,
                                key))
                .containsExactly("NEW", "NEW", "NONE");
        assertThat(
                        jdbc.queryForList(
                                "select actor_account_id from experience_flag_change where"
                                        + " feature_key = ?",
                                Long.class,
                                key))
                .containsOnly(oldAccount)
                .hasSize(3);
        assertThatThrownBy(() -> store.change(key, ExperienceAudience.ALL, 2, newAccount))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        failure -> {
                            assertThat(failure.toResponse().getStatusCode())
                                    .isEqualTo(HttpStatus.CONFLICT);
                        });
        assertThat(store.read(key)).isEqualTo(hidden);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from experience_flag_change where feature_key = ?",
                                Long.class,
                                key))
                .isEqualTo(3L);
    }

    private long createAccount() {
        return accounts.saveAndFlush(new Account(UUID.randomUUID() + "@test.invalid", "hash"))
                .getId();
    }
}
