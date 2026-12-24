package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.account.AppRole;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** Exercises server-owned configuration without granting an application permission. */
class FeatureRolloutConfigurationTest {
    private static final String FEATURE = "developer-preview";
    private static final String KILL_SWITCH = "jausi.features.kill-switch";
    private static final String RULES = "jausi.features.rules";
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private static final Set<AppRole> DEV = Set.of(AppRole.USER, AppRole.DEV);
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);

    private final ApplicationContextRunner context =
            new ApplicationContextRunner().withUserConfiguration(FeatureRolloutConfiguration.class);

    @Test
    void defaultsOffWithNoConfiguredRollout() {
        context.run(application -> {
            assertThat(application).hasSingleBean(FeaturePolicy.class);
            assertOff(application.getBean(FeaturePolicy.class));
        });
        context.withPropertyValues(KILL_SWITCH + "=false")
                .run(application -> assertOff(application.getBean(FeaturePolicy.class)));
    }

    @Test
    void defaultKillSwitchClosesEvenAnExplicitRule() {
        context.withPropertyValues(RULES + "=" + FEATURE + "=ALL")
                .run(application -> assertOff(application.getBean(FeaturePolicy.class)));
    }

    @Test
    void usesExactDeveloperAuthorityOnlyWhenExplicitlyConfigured() {
        context.withPropertyValues(KILL_SWITCH + "=false", RULES + "=" + FEATURE + "=DEV")
                .run(application -> {
                    var policy = application.getBean(FeaturePolicy.class);
                    assertThat(policy.enabled(FEATURE, 1, DEV)).isTrue();
                    assertThat(policy.enabled(FEATURE, 1, USER)).isFalse();
                    assertThat(policy.enabled(FEATURE, 1, OWNER)).isFalse();
                });
    }

    @Test
    void cohortUsesOnlyExplicitPositiveAccountIdentifiers() {
        context.withPropertyValues(KILL_SWITCH + "=false", RULES + "=" + FEATURE + "=COHORT:1,2")
                .run(application -> {
                    var policy = application.getBean(FeaturePolicy.class);
                    assertThat(policy.enabled(FEATURE, 1, USER)).isTrue();
                    assertThat(policy.enabled(FEATURE, 2, OWNER)).isTrue();
                    assertThat(policy.enabled(FEATURE, 3, DEV)).isFalse();
                    assertThat(policy.enabled(FEATURE, 0, DEV)).isFalse();
                });
    }

    @Test
    void allCannotAuthorizeAnonymousOrAnyUnregisteredFeature() {
        context.withPropertyValues(KILL_SWITCH + "=false", RULES + "=" + FEATURE + "=ALL")
                .run(application -> {
                    var policy = application.getBean(FeaturePolicy.class);
                    assertThat(policy.enabled(FEATURE, 1, USER)).isTrue();
                    assertThat(policy.enabled(FEATURE, 0, USER)).isFalse();
                    assertThat(policy.enabled(FEATURE, 1, Set.of())).isFalse();
                    assertThat(policy.enabled("admin-console", 1, OWNER)).isFalse();
                    assertThat(policy.enabled("admin-audit", 1, OWNER)).isFalse();
                    assertThat(policy.enabled("admin-users", 1, OWNER)).isFalse();
                    assertThat(policy.enabled("DEVELOPER-PREVIEW", 1, OWNER)).isFalse();
                });
    }

    @Test
    void malformedOrUnknownRulesCloseEverythingWithoutBreakingApplicationStartup() {
        for (String invalid :
                Set.of(
                        FEATURE + "=ALL;" + FEATURE + "=DEV",
                        FEATURE + "=ALL;admin-console=ALL",
                        FEATURE + "=ALL;unknown=OFF",
                        FEATURE + "=ALL;",
                        ";" + FEATURE + "=ALL",
                        FEATURE + "=ALL;;unknown=OFF",
                        FEATURE,
                        FEATURE + "=COHORT:1,1",
                        FEATURE + "=COHORT:01",
                        FEATURE + "=ALL=DEV",
                        FEATURE + "=all")) {
            context.withPropertyValues(KILL_SWITCH + "=false", RULES + "=" + invalid)
                    .run(application -> assertOff(application.getBean(FeaturePolicy.class)));
        }
    }

    @Test
    void killSwitchIsStrictAndOverridesEveryRolloutMode() {
        for (String rule : Set.of("OFF", "DEV", "ALL", "COHORT:1")) {
            for (String killSwitch : Set.of("true", "FALSE", "1", "yes", "")) {
                context.withPropertyValues(
                                KILL_SWITCH + "=" + killSwitch, RULES + "=" + FEATURE + "=" + rule)
                        .run(application -> assertOff(application.getBean(FeaturePolicy.class)));
            }
        }
    }

    private static void assertOff(FeaturePolicy policy) {
        assertThat(policy.enabled(FEATURE, 1, USER)).isFalse();
        assertThat(policy.enabled(FEATURE, 1, DEV)).isFalse();
        assertThat(policy.enabled(FEATURE, 1, OWNER)).isFalse();
    }
}
