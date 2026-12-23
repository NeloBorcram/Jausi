package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.account.AppRole;
import at.jausi.feature.FeaturePolicy.Mode;
import at.jausi.feature.FeaturePolicy.Rule;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Feature exposure is independent of permission to execute a privileged operation. */
class FeaturePolicyTest {
    private static final String FEATURE = "admin-audit";
    private static final long SELECTED = 42L;
    private static final long OTHER = 43L;
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private static final Set<AppRole> DEV = Set.of(AppRole.USER, AppRole.DEV);
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);

    @Test
    void defaultsOffEvenForOwnerAndDeveloper() {
        FeaturePolicy policy = new FeaturePolicy(false, Map.of());
        assertThat(policy.enabled(FEATURE, SELECTED, USER)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, DEV)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, OWNER)).isFalse();
    }

    @Test
    void knownFeatureIsNotMatchedByPrefixCaseOrAnotherName() {
        FeaturePolicy policy = policy(false, Mode.ALL, Set.of());
        assertThat(policy.enabled(FEATURE, SELECTED, USER)).isTrue();
        for (String other : Set.of("admin", "ADMIN-AUDIT", "admin-audit-v2", "")) {
            assertThat(policy.enabled(other, SELECTED, USER)).isFalse();
        }
    }

    @Test
    void explicitOffOverridesDeveloperOwnerAndCohort() {
        FeaturePolicy policy = policy(false, Mode.OFF, Set.of(SELECTED));
        assertThat(policy.enabled(FEATURE, SELECTED, DEV)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, OWNER)).isFalse();
    }

    @Test
    void killSwitchOverridesEveryRolloutMode() {
        for (Mode mode : Mode.values()) {
            FeaturePolicy policy = policy(true, mode, Set.of(SELECTED));
            assertThat(policy.enabled(FEATURE, SELECTED, DEV)).isFalse();
            assertThat(policy.enabled(FEATURE, SELECTED, OWNER)).isFalse();
            assertThat(policy.enabled(FEATURE, SELECTED, USER)).isFalse();
        }
    }

    @Test
    void developerRolloutNeedsExactEffectiveDeveloperRole() {
        FeaturePolicy policy = policy(false, Mode.DEV, Set.of(SELECTED));
        assertThat(policy.enabled(FEATURE, OTHER, DEV)).isTrue();
        assertThat(policy.enabled(FEATURE, SELECTED, USER)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, OWNER)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, Set.of(AppRole.USER, AppRole.ADMIN)))
                .isFalse();
    }

    @Test
    void cohortExposureUsesExactCurrentActorRegardlessOfOtherPrivileges() {
        FeaturePolicy policy = policy(false, Mode.COHORT, Set.of(SELECTED));
        assertThat(policy.enabled(FEATURE, SELECTED, USER)).isTrue();
        assertThat(policy.enabled(FEATURE, SELECTED, OWNER)).isTrue();
        assertThat(policy.enabled(FEATURE, OTHER, DEV)).isFalse();
        assertThat(policy.enabled(FEATURE, OTHER, OWNER)).isFalse();
        assertThat(policy(false, Mode.COHORT, Set.of()).enabled(FEATURE, SELECTED, OWNER))
                .isFalse();
    }

    @Test
    void allMeansAuthenticatedApplicationUsersAndNeverAnonymousOrMissingAuthority() {
        FeaturePolicy policy = policy(false, Mode.ALL, Set.of());
        assertThat(policy.enabled(FEATURE, SELECTED, USER)).isTrue();
        assertThat(policy.enabled(FEATURE, OTHER, OWNER)).isTrue();
        assertThat(policy.enabled(FEATURE, 0, USER)).isFalse();
        assertThat(policy.enabled(FEATURE, -1, OWNER)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, Set.of())).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, null)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, Set.of(AppRole.DEV))).isFalse();
    }

    @Test
    void anEnabledFeatureDoesNotGrantAnyRole() {
        FeaturePolicy policy = policy(false, Mode.ALL, Set.of());
        Set<AppRole> effectiveRoles = new HashSet<>(USER);
        assertThat(policy.enabled(FEATURE, SELECTED, effectiveRoles)).isTrue();
        assertThat(effectiveRoles).containsExactly(AppRole.USER);
    }

    @Test
    void changingCallerOwnedConfigurationCannotEnableFeature() {
        Map<String, Rule> rules = new HashMap<>();
        Set<Long> cohort = new HashSet<>(Set.of(SELECTED));
        rules.put(FEATURE, new Rule(Mode.COHORT, cohort));
        FeaturePolicy policy = new FeaturePolicy(false, rules);
        cohort.add(OTHER);
        rules.put(FEATURE, new Rule(Mode.ALL, Set.of()));
        assertThat(policy.enabled(FEATURE, OTHER, USER)).isFalse();
        assertThat(policy.enabled(FEATURE, SELECTED, USER)).isTrue();
    }

    private static FeaturePolicy policy(boolean killSwitch, Mode mode, Set<Long> cohort) {
        return new FeaturePolicy(killSwitch, Map.of(FEATURE, new Rule(mode, cohort)));
    }
}
