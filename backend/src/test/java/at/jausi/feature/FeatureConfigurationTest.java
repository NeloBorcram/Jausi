package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.account.AppRole;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class FeatureConfigurationTest {
    private static final Set<String> FEATURES =
            Set.of("admin-audit", "admin-console", "admin-users", "preview");
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private static final Set<AppRole> DEV = Set.of(AppRole.USER, AppRole.DEV);
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);

    @Test
    void omittedFeaturesDefaultToOffEvenForPrivilegedUsers() {
        var config = FeatureConfiguration.parse(FEATURES, "false", Map.of());
        assertThat(config.valid()).isTrue();
        for (String feature : FEATURES) {
            assertThat(config.policy().enabled(feature, 1, DEV)).isFalse();
            assertThat(config.policy().enabled(feature, 1, OWNER)).isFalse();
        }
    }

    @Test
    void explicitModesPreservePolicySemantics() {
        var config =
                FeatureConfiguration.parse(
                        FEATURES,
                        "false",
                        Map.of(
                                "admin-console", "ALL",
                                "admin-audit", "DEV",
                                "admin-users", "COHORT:1,2",
                                "preview", "OFF"));
        assertThat(config.valid()).isTrue();
        var policy = config.policy();
        assertThat(policy.enabled("admin-console", 1, USER)).isTrue();
        assertThat(policy.enabled("admin-console", 0, USER)).isFalse();
        assertThat(policy.enabled("admin-console", 1, Set.of(AppRole.OWNER))).isFalse();
        assertThat(policy.enabled("admin-audit", 1, DEV)).isTrue();
        assertThat(policy.enabled("admin-audit", 1, OWNER)).isFalse();
        assertThat(policy.enabled("admin-users", 1, USER)).isTrue();
        assertThat(policy.enabled("admin-users", 2, OWNER)).isTrue();
        assertThat(policy.enabled("admin-users", 3, DEV)).isFalse();
        assertThat(policy.enabled("preview", 1, DEV)).isFalse();
        assertThat(policy.enabled("unknown", 1, DEV)).isFalse();
    }

    @Test
    void killSwitchDisablesEveryMode() {
        var config =
                FeatureConfiguration.parse(
                        FEATURES,
                        "true",
                        Map.of(
                                "admin-console",
                                "ALL",
                                "admin-audit",
                                "DEV",
                                "admin-users",
                                "COHORT:1"));
        assertThat(config.valid()).isTrue();
        assertAllOff(config.policy());
    }

    @Test
    void malformedKillSwitchDisablesEveryFeature() {
        for (String value : new String[] {null, "", "TRUE", "False", " false", "true ", "1"}) {
            var config =
                    FeatureConfiguration.parse(FEATURES, value, Map.of("admin-console", "ALL"));
            assertThat(config.valid()).isFalse();
            assertAllOff(config.policy());
        }
    }

    @Test
    void unknownFeaturesAndInvalidRulesFailClosedGlobally() {
        assertInvalid(Map.of("admin-console", "ALL", "admin-users-v2", "ALL"));
        assertInvalid(Map.of("admin-console", "ALL", "ADMIN-AUDIT", "DEV"));
        for (String rule :
                Set.of(
                        "",
                        "all",
                        "ALL ",
                        "Off",
                        " DEV",
                        "COHORT",
                        "COHORT:",
                        "COHORT:1,1",
                        "COHORT:0",
                        "COHORT:-1",
                        "COHORT:+1",
                        "COHORT:01",
                        "COHORT:1, 2",
                        "COHORT:1,",
                        "COHORT:,1",
                        "COHORT:1,,2",
                        "COHORT:9223372036854775808",
                        "ALL:1",
                        "DEV:1")) {
            assertInvalid(Map.of("admin-console", "ALL", "admin-users", rule));
        }
    }

    @Test
    void parsedPolicyDoesNotChangeWhenCallerChangesInput() {
        Map<String, String> rules = new HashMap<>(Map.of("admin-users", "COHORT:1"));
        var config = FeatureConfiguration.parse(FEATURES, "false", rules);
        rules.put("admin-users", "ALL");
        rules.put("preview", "ALL");
        assertThat(config.valid()).isTrue();
        assertThat(config.policy().enabled("admin-users", 2, USER)).isFalse();
        assertThat(config.policy().enabled("admin-users", 1, USER)).isTrue();
        assertThat(config.policy().enabled("preview", 1, DEV)).isFalse();
    }

    private static void assertInvalid(Map<String, String> rules) {
        var config = FeatureConfiguration.parse(FEATURES, "false", rules);
        assertThat(config.valid()).isFalse();
        assertAllOff(config.policy());
    }

    private static void assertAllOff(FeaturePolicy policy) {
        for (String feature : FEATURES) {
            assertThat(policy.enabled(feature, 1, USER)).isFalse();
            assertThat(policy.enabled(feature, 1, DEV)).isFalse();
            assertThat(policy.enabled(feature, 1, OWNER)).isFalse();
        }
    }
}
