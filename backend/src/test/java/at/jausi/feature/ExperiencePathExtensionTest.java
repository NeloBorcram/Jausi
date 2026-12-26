package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class ExperiencePathExtensionTest {
    private static final List<String> PATHS =
            List.of(
                    "starter-catalog",
                    "starter-variants",
                    "starter-pantry-matching",
                    "pantry-quick-start");
    private static final String PREFIX = "jausi.features.controls.";
    private final MockEnvironment environment = new MockEnvironment();
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final ExperienceFlagStore store = mock(ExperienceFlagStore.class);

    @BeforeEach
    void configure() {
        environment.setProperty("jausi.experience.controls.enabled", "true");
        environment.setProperty(PREFIX + "environment", "STAGING");
        environment.setProperty(PREFIX + "protected-staging", "true");
        environment.setProperty("jausi.admin.console.enabled", "true");
        for (String key : PATHS) {
            for (String prerequisite :
                    List.of(".exposure-approved", ".security-approved", ".privacy-approved")) {
                environment.setProperty(PREFIX + key + prerequisite, "true");
            }
        }
        when(account.id()).thenReturn(41L);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
    }

    private ExperienceFlagBoundary boundary(boolean killed) {
        return new ExperienceFlagBoundary(environment, new FeaturePolicy(killed, Map.of()));
    }

    private ExperienceFlagService service(boolean killed) {
        return new ExperienceFlagService(account, roles, boundary(killed), store, environment);
    }

    @Test
    void independentUiPathsDoNotRequireProfileProcessingApproval() {
        for (String key : PATHS) assertThat(boundary(false).enabled(key)).isTrue();
        assertThat(boundary(false).enabled("preference-wizard")).isFalse();
        environment.setProperty(PREFIX + "starter-variants.security-approved", "false");
        assertThat(boundary(false).enabled("starter-variants")).isFalse();
        assertThat(boundary(false).enabled("starter-catalog")).isTrue();
    }

    @Test
    void managedHintsNarrowIndependentlyAndNeverRevealAnUnapprovedPath() {
        when(store.read("starter-catalog"))
                .thenReturn(
                        new ExperienceFlagStore.Setting(
                                "starter-catalog", ExperienceAudience.ALL, 1, Instant.EPOCH));
        when(store.read("starter-variants"))
                .thenReturn(
                        new ExperienceFlagStore.Setting(
                                "starter-variants", ExperienceAudience.NONE, 1, null));
        when(store.read("starter-pantry-matching"))
                .thenThrow(new IllegalStateException("Unavailable"));
        environment.setProperty(PREFIX + "pantry-quick-start.exposure-approved", "false");
        assertThat(service(false).exposure(41L))
                .containsExactlyInAnyOrderEntriesOf(
                        Map.of(
                                "starter-catalog", true,
                                "starter-variants", false,
                                "starter-pantry-matching", false,
                                "pantry-quick-start", false));
    }

    @Test
    void disabledRuntimePreservesLegacyPathsButKillAndInvalidApprovalCloseManagedHints() {
        var hidden =
                Map.of(
                        "starter-catalog", false,
                        "starter-variants", false,
                        "starter-pantry-matching", false,
                        "pantry-quick-start", false);
        environment.setProperty("jausi.experience.controls.enabled", "false");
        assertThat(service(false).exposure(41L)).isEmpty();
        environment.setProperty("jausi.experience.controls.enabled", "TRUE");
        assertThat(service(false).exposure(41L)).isEqualTo(hidden);
        environment.setProperty("jausi.experience.controls.enabled", "true");
        assertThat(service(true).exposure(41L)).isEqualTo(hidden);
        environment.setProperty(PREFIX + "environment", "PRODUCTION");
        assertThat(service(false).exposure(41L)).isEqualTo(hidden);
    }

    @Test
    void authenticatedResponseOmitsDisabledRuntimeMapButSendsManagedValuesWithoutCaching() {
        var rollout = new CurrentFeatureRollout(account, roles, new FeaturePolicy(false, Map.of()));
        var controller = new FeatureExposureController(account, rollout, null, service(false));
        var mapper = JsonMapper.builder().build();
        environment.setProperty("jausi.experience.controls.enabled", "false");
        var legacy = controller.features();
        assertThat(legacy.getHeaders().getCacheControl()).isEqualTo("no-store");
        JsonNode legacyJson = mapper.valueToTree(legacy.getBody());
        assertThat(legacyJson.size()).isEqualTo(1);
        assertThat(legacyJson.path("developerPreview").asBoolean()).isFalse();
        assertThat(legacyJson.has("experienceFlags")).isFalse();
        assertThat(legacyJson.has("preferenceWizard")).isFalse();

        environment.setProperty("jausi.experience.controls.enabled", "true");
        when(store.read("starter-catalog"))
                .thenReturn(
                        new ExperienceFlagStore.Setting(
                                "starter-catalog", ExperienceAudience.ALL, 1, Instant.EPOCH));
        var managed = controller.features();
        assertThat(managed.getHeaders().getCacheControl()).isEqualTo("no-store");
        JsonNode managedJson = mapper.valueToTree(managed.getBody());
        JsonNode flags = managedJson.path("experienceFlags");
        assertThat(flags.size()).isEqualTo(4);
        assertThat(flags.path("starter-catalog").asBoolean()).isTrue();
        assertThat(flags.path("starter-variants").asBoolean()).isFalse();
        assertThat(flags.path("starter-pantry-matching").asBoolean()).isFalse();
        assertThat(flags.path("pantry-quick-start").asBoolean()).isFalse();
        assertThat(flags.has("preference-wizard")).isFalse();
    }
}
