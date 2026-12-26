package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import com.fasterxml.jackson.annotation.JsonInclude;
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

    FeatureExposureController(CurrentAccount account, CurrentFeatureRollout rollout) {
        this(account, rollout, null);
    }

    @Autowired
    FeatureExposureController(
            CurrentAccount account, CurrentFeatureRollout rollout, PreferenceWizardPolicy wizard) {
        this.account = account;
        this.rollout = rollout;
        this.wizard = wizard;
    }

    @GetMapping("/api/auth/features")
    ResponseEntity<Features> features() {
        long actor = account.id();
        if (actor <= 0) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        boolean developerPreview = rollout.enabled("developer-preview");
        boolean preferenceWizard = wizard != null && wizard.enabled();
        if (account.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new Features(developerPreview, preferenceWizard));
    }

    record Features(
            boolean developerPreview,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean preferenceWizard) {
        Features(boolean developerPreview) {
            this(developerPreview, false);
        }
    }
}
