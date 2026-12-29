package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import at.jausi.account.RecipeIntegrationAccess;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Read-only exposure hints for the current session, not authorization for any operation. */
@RestController
class FeatureExposureController {
    private final CurrentAccount account;
    private final CurrentFeatureRollout rollout;
    private final PreferenceWizardPolicy wizard;
    private final ExperienceFlagService experience;
    private final RecipeIntegrationAccess integration;
    private final boolean importEnabled;

    FeatureExposureController(CurrentAccount account, CurrentFeatureRollout rollout) {
        this(account, rollout, null, null);
    }

    FeatureExposureController(
            CurrentAccount account, CurrentFeatureRollout rollout, PreferenceWizardPolicy wizard) {
        this(account, rollout, wizard, null);
    }

    FeatureExposureController(
            CurrentAccount account,
            CurrentFeatureRollout rollout,
            PreferenceWizardPolicy wizard,
            ExperienceFlagService experience) {
        this(account, rollout, wizard, experience, null, false);
    }

    @Autowired
    FeatureExposureController(
            CurrentAccount account,
            CurrentFeatureRollout rollout,
            PreferenceWizardPolicy wizard,
            ExperienceFlagService experience,
            RecipeIntegrationAccess integration,
            @Value("${jausi.recipe-import.enabled:false}") boolean importEnabled) {
        this.integration = integration;
        this.importEnabled = importEnabled;
        this.account = account;
        this.rollout = rollout;
        this.wizard = wizard;
        this.experience = experience;
    }

    @GetMapping("/api/auth/features")
    ResponseEntity<Features> features() {
        long actor = account.id();
        if (actor <= 0) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        boolean developerPreview = rollout.enabled("developer-preview");
        boolean preferenceWizard = wizard != null && wizard.enabled();
        Map<String, Boolean> experienceFlags =
                experience == null ? Map.of() : experience.exposure(actor);
        Map<String, Boolean> recipeIntegration = new LinkedHashMap<>();
        if (importEnabled) recipeIntegration.put("recipe-import", true);
        if (integration != null && integration.eligible(actor))
            recipeIntegration.put("recipe-external", true);
        if (integration != null && integration.catalogEnabled()) {
            if (experienceFlags.getOrDefault("starter-catalog", true))
                recipeIntegration.put("recipe-editorial", true);
            if (integration.canEditCatalog(actor)) recipeIntegration.put("recipe-editor", true);
            if (integration.canPublishCatalog(actor))
                recipeIntegration.put("recipe-publisher", true);
        }
        if (account.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(
                        new Features(
                                developerPreview,
                                preferenceWizard,
                                experienceFlags,
                                Map.copyOf(recipeIntegration)));
    }

    record Features(
            boolean developerPreview,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean preferenceWizard,
            @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, Boolean> experienceFlags,
            @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, Boolean> recipeIntegration) {
        Features(
                boolean developerPreview,
                boolean preferenceWizard,
                Map<String, Boolean> experienceFlags) {
            this(developerPreview, preferenceWizard, experienceFlags, Map.of());
        }

        Features(boolean developerPreview) {
            this(developerPreview, false, Map.of());
        }

        Features(boolean developerPreview, boolean preferenceWizard) {
            this(developerPreview, preferenceWizard, Map.of());
        }
    }
}
