package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class FullExperienceModeTest {
    private static final long ACTOR = 41L;
    private final MockEnvironment environment =
            new MockEnvironment()
                    .withProperty("jausi.experience.full", "true")
                    .withProperty("jausi.experience.controls.enabled", "false")
                    .withProperty("jausi.features.controls.environment", "PRODUCTION")
                    .withProperty("jausi.profile.enabled", "false");
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final ExperienceFlagStore store = mock(ExperienceFlagStore.class);
    private final FeaturePolicy legacyRollout = new FeaturePolicy(true, Map.of());
    private final ExperienceFlagBoundary boundary =
            new ExperienceFlagBoundary(environment, legacyRollout);
    private final ExperienceFlagService service =
            new ExperienceFlagService(account, roles, boundary, store, environment);

    @BeforeEach
    void sessionAndUntouchedFlags() {
        when(account.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        for (String key : ExperienceFlagBoundary.KEYS) {
            when(store.read(key))
                    .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 0, null));
        }
    }

    @Test
    void fullModeUsesRegisteredDefaultsOnBothHostingEnvironmentsWithoutLegacyVariables() {
        for (String deployment : new String[] {"STAGING", "PRODUCTION"}) {
            environment.setProperty("jausi.features.controls.environment", deployment);
            assertThat(boundary.adminTargetingEnabled()).isTrue();
            assertThat(service.readAdmin())
                    .hasSize(5)
                    .allSatisfy(
                            setting -> {
                                assertThat(setting.audience()).isEqualTo(ExperienceAudience.ALL);
                                assertThat(setting.revision()).isZero();
                            });
            assertThat(service.exposure(ACTOR)).hasSize(4).containsOnlyValues(true);
            assertThat(
                            new PreferenceWizardPolicy(
                                            account, roles, legacyRollout, environment, service)
                                    .enabled())
                    .isTrue();
        }
    }

    @Test
    void explicitOffAndTargetedDecisionsSurviveTheFullDefault() {
        String key = "starter-catalog";
        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 1, null));
        assertThat(service.exposure(ACTOR)).containsEntry(key, false);
        assertThat(service.readAdmin())
                .anySatisfy(
                        setting -> {
                            assertThat(setting.key()).isEqualTo(key);
                            assertThat(setting.audience()).isEqualTo(ExperienceAudience.NONE);
                            assertThat(setting.revision()).isEqualTo(1);
                        });
        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.BETA, 2, null));
        when(store.betaMember(key, ACTOR, 2)).thenReturn(true, false);
        assertThat(service.enabled(key, ACTOR)).isTrue();
        assertThat(service.enabled(key, ACTOR)).isFalse();
    }

    @Test
    void ordinaryAccountCannotManageFlagsOrUseAnotherAccount() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertThat(service.exposure(ACTOR)).hasSize(4).containsOnlyValues(true);
        assertThatThrownBy(service::readAdmin).isInstanceOf(ApiException.class);
        assertThatThrownBy(service::readBeta).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.change("starter-catalog", ExperienceAudience.ALL, 0))
                .isInstanceOf(ApiException.class);
        assertThat(service.enabled("starter-catalog", ACTOR + 1)).isFalse();
        assertThat(service.enabled("admin-console", ACTOR)).isFalse();
    }
}
