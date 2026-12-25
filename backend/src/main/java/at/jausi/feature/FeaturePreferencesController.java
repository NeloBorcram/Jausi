package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import at.jausi.web.ApiException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class FeaturePreferencesController {
    private final CurrentAccount current;
    private final FeaturePreferencesService preferences;

    FeaturePreferencesController(CurrentAccount current, FeaturePreferencesService preferences) {
        this.current = current;
        this.preferences = preferences;
    }

    @GetMapping("/api/account/feature-preferences")
    ResponseEntity<FeaturePreferencesService.Snapshot> read() {
        long actor = current.id();
        return response(actor, preferences.read());
    }

    @PatchMapping("/api/account/feature-preferences")
    ResponseEntity<FeaturePreferencesService.Snapshot> change(@RequestBody JsonNode body) {
        long actor = current.id();
        if (body == null
                || !body.isObject()
                || body.size() != 2
                || !body.has("feature")
                || !body.get("feature").isString()
                || !FeaturePreferencesService.FEATURE.equals(body.get("feature").asString())
                || !body.has("enabled")
                || !body.get("enabled").isBoolean()) {
            throw ApiException.validation("other", "INVALID");
        }
        return response(
                actor,
                preferences.change(
                        body.get("feature").asString(), body.get("enabled").asBoolean()));
    }

    private ResponseEntity<FeaturePreferencesService.Snapshot> response(
            long actor, FeaturePreferencesService.Snapshot value) {
        if (actor <= 0 || current.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session binding");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }
}
