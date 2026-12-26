package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class PreferenceWizardPolicyTest {
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final MockEnvironment environment = new MockEnvironment();
    private final ExperienceFlagService runtime = mock(ExperienceFlagService.class);
    private final FeaturePolicy rollout =
            new FeaturePolicy(
                    false,
                    Map.of(
                            "preference-wizard",
                            new FeaturePolicy.Rule(FeaturePolicy.Mode.ALL, Set.of())));

    @BeforeEach
    void configure() {
        when(account.id()).thenReturn(42L);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        environment.setProperty("jausi.features.controls.enabled", "true");
        environment.setProperty("jausi.features.controls.environment", "STAGING");
        environment.setProperty("jausi.features.controls.protected-staging", "true");
        environment.setProperty(
                "jausi.features.controls.preference-wizard.exposure-approved", "true");
        environment.setProperty(
                "jausi.features.controls.preference-wizard.security-approved", "true");
        environment.setProperty(
                "jausi.features.controls.preference-wizard.privacy-approved", "true");
        environment.setProperty("jausi.profile.enabled", "true");
    }

    private boolean allowed() {
        return new PreferenceWizardPolicy(account, roles, rollout, environment).enabled();
    }

    @Test
    void defaultAndNewWithoutAuthoritativeCreationMetadataRemainHidden() {
        assertThat(allowed()).isFalse();
        environment.setProperty("jausi.profile.wizard.audience", "NEW");
        assertThat(allowed()).isFalse();
    }

    @Test
    void eligibleStagingAllNeedsEachOfTheBoundaryApprovals() {
        environment.setProperty("jausi.profile.wizard.audience", "ALL");
        assertThat(allowed()).isTrue();
        for (String key :
                Set.of(
                        "jausi.features.controls.enabled",
                        "jausi.features.controls.protected-staging",
                        "jausi.features.controls.preference-wizard.exposure-approved",
                        "jausi.features.controls.preference-wizard.security-approved",
                        "jausi.features.controls.preference-wizard.privacy-approved",
                        "jausi.profile.enabled")) {
            environment.setProperty(key, "false");
            assertThat(allowed()).as(key).isFalse();
            environment.setProperty(key, "true");
        }
        environment.setProperty("jausi.features.controls.environment", "PRODUCTION");
        assertThat(allowed()).isFalse();
    }

    @Test
    void globalKillSwitchCannotBeOverridden() {
        environment.setProperty("jausi.profile.wizard.audience", "ALL");
        var killed =
                new FeaturePolicy(
                        true,
                        Map.of(
                                "preference-wizard",
                                new FeaturePolicy.Rule(FeaturePolicy.Mode.ALL, Set.of())));
        assertThat(new PreferenceWizardPolicy(account, roles, killed, environment).enabled())
                .isFalse();
    }

    @Test
    void runtimeAudienceTakesPrecedenceWhenExplicitlyEnabled() {
        environment.setProperty("jausi.experience.controls.enabled", "true");
        environment.setProperty("jausi.profile.wizard.audience", "NONE");
        when(runtime.enabled("preference-wizard", 42L)).thenReturn(true);
        assertThat(runtimeAllowed(rollout)).isTrue();

        environment.setProperty("jausi.profile.wizard.audience", "ALL");
        when(runtime.enabled("preference-wizard", 42L)).thenReturn(false);
        assertThat(runtimeAllowed(rollout)).isFalse();

        when(runtime.enabled("preference-wizard", 42L))
                .thenThrow(new IllegalStateException("Unavailable"));
        assertThat(runtimeAllowed(rollout)).isFalse();
    }

    @Test
    void disabledRuntimeRetainsStartupAudienceAndNeverConsultsRuntime() {
        environment.setProperty("jausi.experience.controls.enabled", "false");
        environment.setProperty("jausi.profile.wizard.audience", "ALL");
        assertThat(runtimeAllowed(rollout)).isTrue();

        environment.setProperty("jausi.profile.wizard.audience", "NONE");
        assertThat(runtimeAllowed(rollout)).isFalse();
        verifyNoInteractions(runtime);
    }

    @Test
    void runtimeCannotExceedDeploymentAndRolloutCeilings() {
        environment.setProperty("jausi.experience.controls.enabled", "true");
        when(runtime.enabled("preference-wizard", 42L)).thenReturn(true);
        assertThat(runtimeAllowed(rollout)).isTrue();

        var killed = new FeaturePolicy(true, Map.of());
        assertThat(runtimeAllowed(killed)).isFalse();
        var unregistered = new FeaturePolicy(false, Map.of());
        assertThat(runtimeAllowed(unregistered)).isFalse();

        environment.setProperty("jausi.features.controls.environment", "PRODUCTION");
        assertThat(runtimeAllowed(rollout)).isFalse();
        environment.setProperty("jausi.features.controls.environment", "STAGING");
        environment.setProperty(
                "jausi.features.controls.preference-wizard.privacy-approved", "false");
        assertThat(runtimeAllowed(rollout)).isFalse();
    }

    private boolean runtimeAllowed(FeaturePolicy policy) {
        return new PreferenceWizardPolicy(account, roles, policy, environment, runtime).enabled();
    }
}
