package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class ExperienceAudienceTest {
    private static final Instant ENABLED = Instant.parse("2026-12-24T12:00:00Z");
    private static final Instant BEFORE = ENABLED.minusNanos(1);
    private static final Instant AFTER = ENABLED.plusNanos(1);

    @Test
    void noneExcludesAllAccountsRegardlessOfDates() {
        for (Instant created : new Instant[] {BEFORE, ENABLED, AFTER, null}) {
            assertThat(ExperienceAudience.NONE.includes(created, ENABLED)).isFalse();
            assertThat(ExperienceAudience.NONE.includes(created, null)).isFalse();
        }
    }

    @Test
    void newIncludesRegistrationAtOrAfterTheActivationBoundary() {
        assertThat(ExperienceAudience.NEW.includes(BEFORE, ENABLED)).isFalse();
        assertThat(ExperienceAudience.NEW.includes(ENABLED, ENABLED)).isTrue();
        assertThat(ExperienceAudience.NEW.includes(AFTER, ENABLED)).isTrue();
    }

    @Test
    void newFailsClosedIfEitherDateIsUnknown() {
        assertThat(ExperienceAudience.NEW.includes(null, ENABLED)).isFalse();
        assertThat(ExperienceAudience.NEW.includes(AFTER, null)).isFalse();
        assertThat(ExperienceAudience.NEW.includes(null, null)).isFalse();
    }

    @Test
    void allIncludesLegacyAccountsWithoutCreationDates() {
        for (Instant created : new Instant[] {BEFORE, ENABLED, AFTER, null}) {
            assertThat(ExperienceAudience.ALL.includes(created, ENABLED)).isTrue();
            assertThat(ExperienceAudience.ALL.includes(created, null)).isTrue();
        }
    }
}
