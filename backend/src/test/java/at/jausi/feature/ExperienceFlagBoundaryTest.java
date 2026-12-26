package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** A user-experience flag never establishes a protected boundary or an approval. */
class ExperienceFlagBoundaryTest {
    private static final String FEATURE = "preference-wizard";
    private static final String PREFIX = "jausi.features.controls.";
    private static final Map<String, String> APPROVALS =
            Map.of(
                    "jausi.experience.controls.enabled",
                    "true",
                    PREFIX + "environment",
                    "STAGING",
                    PREFIX + "protected-staging",
                    "true",
                    PREFIX + FEATURE + ".exposure-approved",
                    "true",
                    PREFIX + FEATURE + ".security-approved",
                    "true",
                    PREFIX + FEATURE + ".privacy-approved",
                    "true",
                    "jausi.profile.enabled",
                    "true");

    @Test
    void defaultsOffAndRequiresEveryExplicitApproval() {
        assertThat(boundary(new MockEnvironment(), false).enabled(FEATURE)).isFalse();
        assertThat(boundary(approvedExcept(null), false).enabled(FEATURE)).isTrue();
        for (String gate : APPROVALS.keySet()) {
            assertThat(boundary(approvedExcept(gate), false).enabled(FEATURE))
                    .as("missing %s", gate)
                    .isFalse();
        }
    }

    @Test
    void booleanFlagsRequireExactTrueNotTruthyOrWhitespaceValues() {
        for (String gate : APPROVALS.keySet()) {
            if (!"true".equals(APPROVALS.get(gate))) continue;
            for (String value : new String[] {"false", "TRUE", " true", "true ", "1", ""}) {
                var environment = approvedExcept(null).withProperty(gate, value);
                assertThat(boundary(environment, false).enabled(FEATURE))
                        .as("%s=%s", gate, value)
                        .isFalse();
            }
        }
    }

    @Test
    void onlyProtectedStagingCanOfferTheWizard() {
        for (String invalid : new String[] {"PRODUCTION", "UNKNOWN", "staging", "STAGING ", ""}) {
            var environment = approvedExcept(null).withProperty(PREFIX + "environment", invalid);
            assertThat(boundary(environment, false).enabled(FEATURE)).isFalse();
        }
        var production =
                approvedExcept(null)
                        .withProperty(PREFIX + "environment", "PRODUCTION")
                        .withProperty(PREFIX + "protected-staging", "false")
                        .withProperty(PREFIX + "production-approved", "true");
        assertThat(boundary(production, false).enabled(FEATURE)).isFalse();
    }

    @Test
    void globalKillSwitchOverridesApprovalsAndRegistryIsExact() {
        assertThat(boundary(approvedExcept(null), true).enabled(FEATURE)).isFalse();
        var boundary = boundary(approvedExcept(null), false);
        for (String invalid :
                new String[] {null, "", "PREFERENCE-WIZARD", "preference-wizard ", "unknown"}) {
            assertThat(boundary.enabled(invalid)).isFalse();
        }
    }

    private static ExperienceFlagBoundary boundary(MockEnvironment environment, boolean killed) {
        return new ExperienceFlagBoundary(environment, new FeaturePolicy(killed, Map.of()));
    }

    private static MockEnvironment approvedExcept(String omitted) {
        var environment = new MockEnvironment();
        APPROVALS.forEach((key, value) -> {
            if (!key.equals(omitted)) environment.setProperty(key, value);
        });
        return environment;
    }
}
