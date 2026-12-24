package at.jausi.feature;

import at.jausi.account.CurrentAccount;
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

    FeatureExposureController(CurrentAccount account, CurrentFeatureRollout rollout) {
        this.account = account;
        this.rollout = rollout;
    }

    @GetMapping("/api/auth/features")
    ResponseEntity<Features> features() {
        long actor = account.id();
        if (actor <= 0) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        boolean developerPreview = rollout.enabled("developer-preview");
        if (account.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new Features(developerPreview));
    }

    record Features(boolean developerPreview) {}
}
