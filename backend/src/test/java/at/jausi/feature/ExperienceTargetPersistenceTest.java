package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.TestcontainersConfiguration;
import at.jausi.account.Account;
import at.jausi.account.AccountRepository;
import at.jausi.web.ApiException;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** PostgreSQL acceptance: memberships are revisioned, scoped and removed with their account. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ExperienceTargetPersistenceTest {
    private static final String CATALOG = "starter-catalog";
    private static final String VARIANTS = "starter-variants";

    @Autowired JdbcTemplate jdbc;
    @Autowired ExperienceFlagStore store;
    @Autowired AccountRepository accounts;

    @Test
    void migrationPreservesLegacyDefaultsAndStartsWithNoTargetMembership() {
        assertThat(store.readBeta())
                .isEqualTo(new ExperienceFlagStore.BetaRoster(0L, List.of()));
        assertThat(store.read(CATALOG))
                .isEqualTo(
                        new ExperienceFlagStore.Setting(CATALOG, ExperienceAudience.NONE, 0, null));
        assertThat(store.targetIds(CATALOG)).isEmpty();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from experience_selected_target", Long.class))
                .isZero();
        assertThat(jdbc.queryForObject("select count(*) from experience_beta_member", Long.class))
                .isZero();
    }

    @Test
    void independentSelectedAndBetaAudiencesFollowTheirCurrentRevisionAndRoster() {
        long actor = createAccount();
        long first = createAccount();
        long second = createAccount();

        var selected =
                store.change(CATALOG, ExperienceAudience.SELECTED, 0L, actor, List.of(first));
        var beta = store.change(VARIANTS, ExperienceAudience.BETA, 0L, actor);

        assertThat(selected.revision()).isEqualTo(1L);
        assertThat(selected.audience()).isEqualTo(ExperienceAudience.SELECTED);
        assertThat(store.targetIds(CATALOG)).containsExactly(first);
        assertThat(store.selected(CATALOG, first, 1L)).isTrue();
        assertThat(store.selected(CATALOG, second, 1L)).isFalse();
        assertThat(store.selected(CATALOG, first, 0L)).isFalse();
        assertThat(store.selected(VARIANTS, first, beta.revision())).isFalse();
        assertThat(store.betaMember(VARIANTS, first, beta.revision())).isFalse();

        assertThat(store.changeBeta(0L, List.of(second), actor))
                .isEqualTo(new ExperienceFlagStore.BetaRoster(1L, List.of(second)));
        assertThat(store.betaMember(VARIANTS, second, beta.revision())).isTrue();
        assertThat(store.betaMember(VARIANTS, first, beta.revision())).isFalse();
        assertThat(store.betaMember(CATALOG, second, selected.revision())).isFalse();
        assertThat(store.selected(CATALOG, first, selected.revision())).isTrue();

        var changed =
                store.change(CATALOG, ExperienceAudience.SELECTED, 1L, actor, List.of(second));
        assertThat(changed.revision()).isEqualTo(2L);
        assertThat(store.selected(CATALOG, first, 2L)).isFalse();
        assertThat(store.selected(CATALOG, second, 2L)).isTrue();
        assertThat(store.selected(CATALOG, second, 1L)).isFalse();
        assertThat(store.targetIds(CATALOG)).containsExactly(second);

        assertThat(store.changeBeta(1L, List.of(), actor))
                .isEqualTo(new ExperienceFlagStore.BetaRoster(2L, List.of()));
        assertThat(store.betaMember(VARIANTS, second, beta.revision())).isFalse();
        assertThat(store.selected(CATALOG, second, changed.revision())).isTrue();
    }

    @Test
    void switchingAudiencesClearsTargetsAndHistoryRetainsOnlyIds() {
        long actor = createAccount();
        long first = createAccount();
        long second = createAccount();
        store.change(CATALOG, ExperienceAudience.SELECTED, 0L, actor, List.of(second, first));
        assertThat(store.targetIds(CATALOG)).containsExactly(first, second);

        var all = store.change(CATALOG, ExperienceAudience.ALL, 1L, actor);
        assertThat(all.audience()).isEqualTo(ExperienceAudience.ALL);
        assertThat(store.targetIds(CATALOG)).isEmpty();
        assertThat(store.selected(CATALOG, first, 1L)).isFalse();

        var noneSelected = store.change(CATALOG, ExperienceAudience.SELECTED, 2L, actor, List.of());
        assertThat(noneSelected.revision()).isEqualTo(3L);
        assertThat(store.selected(CATALOG, first, 3L)).isFalse();
        assertThat(store.selected(CATALOG, second, 3L)).isFalse();
        assertThat(store.targetIds(CATALOG)).isEmpty();
        assertThat(
                        jdbc.queryForList(
                                """
                                select target_ids from experience_flag_change
                                where feature_key = ? order by revision
                                """,
                                String.class,
                                CATALOG))
                .containsExactly(first + "," + second, "", "");
        assertThat(
                        jdbc.queryForList(
                                """
                                select actor_account_id from experience_flag_change
                                where feature_key = ? order by revision
                                """,
                                Long.class,
                                CATALOG))
                .containsExactly(actor, actor, actor);

        store.changeBeta(0L, List.of(second, first), actor);
        store.changeBeta(1L, List.of(first), actor);
        assertThat(
                        jdbc.queryForList(
                                "select target_ids from experience_beta_change order by revision",
                                String.class))
                .containsExactly(first + "," + second, Long.toString(first));
        assertThat(
                        jdbc.queryForList(
                                """
                                select actor_account_id from experience_beta_change order by revision
                                """,
                                Long.class))
                .containsExactly(actor, actor);
    }

    @Test
    void staleSelectedRevisionCannotOverwriteMembershipOrAppendHistory() {
        long actor = createAccount();
        long first = createAccount();
        long second = createAccount();
        store.change(CATALOG, ExperienceAudience.SELECTED, 0L, actor, List.of(first));

        assertConflict(
                () ->
                        store.change(
                                CATALOG, ExperienceAudience.SELECTED, 0L, actor, List.of(second)));
        assertThat(store.targetIds(CATALOG)).containsExactly(first);
        assertThat(store.read(CATALOG).revision()).isEqualTo(1L);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from experience_flag_change where feature_key = ?",
                                Long.class,
                                CATALOG))
                .isEqualTo(1L);
    }

    @Test
    void staleBetaRevisionCannotOverwriteMembershipOrAppendHistory() {
        long actor = createAccount();
        long first = createAccount();
        long second = createAccount();
        store.changeBeta(0L, List.of(first), actor);

        assertConflict(() -> store.changeBeta(0L, List.of(second), actor));
        assertThat(store.readBeta())
                .isEqualTo(new ExperienceFlagStore.BetaRoster(1L, List.of(first)));
        assertThat(jdbc.queryForObject("select count(*) from experience_beta_change", Long.class))
                .isEqualTo(1L);
    }

    @Test
    void deletionRemovesAllActiveMembershipsWithoutChangingHistoricalPseudonymousAuditIds() {
        long actor = createAccount();
        long person = createAccount();
        long remaining = createAccount();
        store.change(CATALOG, ExperienceAudience.SELECTED, 0L, actor, List.of(person, remaining));
        store.change(VARIANTS, ExperienceAudience.BETA, 0L, actor);
        store.changeBeta(0L, List.of(person, remaining), actor);

        accounts.deleteById(person);
        accounts.flush();

        assertThat(store.targetIds(CATALOG)).containsExactly(remaining);
        assertThat(store.readBeta().targetIds()).containsExactly(remaining);
        assertThat(store.selected(CATALOG, person, 1L)).isFalse();
        assertThat(store.betaMember(VARIANTS, person, 1L)).isFalse();
        assertThat(store.selected(CATALOG, remaining, 1L)).isTrue();
        assertThat(store.betaMember(VARIANTS, remaining, 1L)).isTrue();
        assertThat(
                        jdbc.queryForObject(
                                """
                                select target_ids from experience_flag_change
                                where feature_key = ? and revision = 1
                                """,
                                String.class,
                                CATALOG))
                .isEqualTo(person + "," + remaining);
        assertThat(
                        jdbc.queryForObject(
                                "select target_ids from experience_beta_change where revision = 1",
                                String.class))
                .isEqualTo(person + "," + remaining);
    }

    @Test
    void databaseRejectsNonexistentSelectedAccounts() {
        assertThatThrownBy(() ->
                        jdbc.update(
                                """
                                insert into experience_selected_target(feature_key, target_id)
                                values (?, ?)
                                """,
                                CATALOG,
                                9007199254740991L))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void betaHistoryIsAppendOnly() {
        long actor = createAccount();
        store.changeBeta(0L, List.of(actor), actor);
        assertThatThrownBy(
                        () -> jdbc.update("update experience_beta_change set target_ids = ''"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private static void assertConflict(Runnable request) {
        assertThatThrownBy(request::run)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        failure ->
                                assertThat(failure.toResponse().getStatusCode())
                                        .isEqualTo(HttpStatus.CONFLICT));
    }

    private long createAccount() {
        return accounts.saveAndFlush(new Account(UUID.randomUUID() + "@test.invalid", "hash"))
                .getId();
    }
}
