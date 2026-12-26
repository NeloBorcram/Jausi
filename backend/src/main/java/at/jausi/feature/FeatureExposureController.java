package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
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

    FeatureExposureController(CurrentAccount account, CurrentFeatureRollout rollout) {
        this(account, rollout, null, null);
    }

    FeatureExposureController(
            CurrentAccount account, CurrentFeatureRollout rollout, PreferenceWizardPolicy wizard) {
        this(account, rollout, wizard, null);
    }

    @Autowired
    FeatureExposureController(
            CurrentAccount account,
            CurrentFeatureRollout rollout,
            PreferenceWizardPolicy wizard,
            ExperienceFlagService experience) {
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
        if (account.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new Features(developerPreview, preferenceWizard, experienceFlags));
    }

    record Features(
            boolean developerPreview,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean preferenceWizard,
            @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, Boolean> experienceFlags) {
        Features(boolean developerPreview) {
            this(developerPreview, false, Map.of());
        }

        Features(boolean developerPreview, boolean preferenceWizard) {
            this(developerPreview, preferenceWizard, Map.of());
        }
    }
}
