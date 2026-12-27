package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.TestcontainersConfiguration;
import at.jausi.account.Account;
import at.jausi.account.AccountRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class BetaWelcomeAttemptsPersistenceTest {
    @Autowired BetaWelcomeAttempts attempts;
    @Autowired AccountRepository accounts;
    @Autowired ExperienceFlagStore flags;
    @Autowired JdbcTemplate jdbc;

    @Test
    void reserveRequiresMembershipAndDeduplicatesAcrossCooldownAndRosterChanges() {
        var target = account();
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        assertThat(attempts.reserve(target, first, false))
                .isEqualTo(BetaWelcomeAttempts.Reservation.NOT_MEMBER);
        flags.changeBeta(0L, List.of(target), target);
        assertThat(attempts.reserve(target, first, false))
                .isEqualTo(BetaWelcomeAttempts.Reservation.CLAIMED);
        assertThat(attempts.status(target, true).lastAttempt().outcome())
                .isEqualTo(BetaWelcomeAttempts.Outcome.ATTEMPTING);
        assertThat(attempts.reserve(target, first, true))
                .isEqualTo(BetaWelcomeAttempts.Reservation.REPLAY);
        assertThat(attempts.reserve(target, second, true))
                .isEqualTo(BetaWelcomeAttempts.Reservation.COOLDOWN);
        attempts.complete(target, first, BetaWelcomeAttempts.Outcome.ACCEPTED);
        age(target);
        assertThat(attempts.reserve(target, second, false))
                .isEqualTo(BetaWelcomeAttempts.Reservation.CONFIRMATION_REQUIRED);
        flags.changeBeta(1L, List.of(), target);
        assertThat(attempts.status(target, true).lastAttempt()).isNull();
        assertThat(attempts.reserve(target, second, true))
                .isEqualTo(BetaWelcomeAttempts.Reservation.NOT_MEMBER);
        flags.changeBeta(2L, List.of(target), target);
        assertThat(attempts.reserve(target, first, true))
                .isEqualTo(BetaWelcomeAttempts.Reservation.REPLAY);
        assertThat(attempts.reserve(target, second, true))
                .isEqualTo(BetaWelcomeAttempts.Reservation.CLAIMED);
        attempts.complete(target, second, BetaWelcomeAttempts.Outcome.SKIPPED);
        age(target);
        assertThat(attempts.status(target, true).requiresConfirmation()).isTrue();
        accounts.deleteById(target);
        accounts.flush();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from experience_beta_mail_attempt where target_id"
                                        + " = ?",
                                Long.class,
                                target))
                .isZero();
    }

    private void age(long target) {
        jdbc.update(
                "update experience_beta_mail_attempt set attempted_at = attempted_at - interval '20"
                        + " minutes' where target_id = ?",
                target);
    }

    private long account() {
        return accounts.saveAndFlush(
                        new Account("beta-attempt-" + UUID.randomUUID() + "@example.test", "x"))
                .getId();
    }
}
