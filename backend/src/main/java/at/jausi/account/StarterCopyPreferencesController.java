package at.jausi.account;

import at.jausi.feature.StarterCatalogAccess;
import at.jausi.web.ApiException;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.JsonNode;

import java.util.Set;

@RestController
class StarterCopyPreferencesController {
    private static final Set<String> MODES = Set.of("ASK", "ALWAYS", "NEVER");
    private final StarterCatalogAccess access;
    private final AccountRepository accounts;
    private final StarterCopyPreferenceRepository preferences;

    StarterCopyPreferencesController(
            StarterCatalogAccess access,
            AccountRepository accounts,
            StarterCopyPreferenceRepository preferences) {
        this.access = access;
        this.accounts = accounts;
        this.preferences = preferences;
    }

    @GetMapping("/api/account/starter-copy-preference")
    ResponseEntity<Preference> read() {
        long account = access.requireEnabled();
        String mode = preferences.findById(account).map(StarterCopyPreference::mode).orElse("ASK");
        return response(mode);
    }

    @PutMapping("/api/account/starter-copy-preference")
    @Transactional
    ResponseEntity<Preference> save(@RequestBody JsonNode body) {
        long account = access.requireEnabled();
        if (body == null
                || !body.isObject()
                || body.size() != 1
                || !body.has("mode")
                || !body.get("mode").isString()
                || !MODES.contains(body.get("mode").asString())) {
            throw ApiException.validation("mode", "INVALID");
        }
        String mode = body.get("mode").asString();
        accounts.findByIdForUpdate(account)
                .orElseThrow(() -> ApiException.notFound("Account not found."));
        if ("ASK".equals(mode)) {
            preferences.deleteById(account);
        } else {
            preferences.save(new StarterCopyPreference(account, mode));
        }
        return response(mode);
    }

    private static ResponseEntity<Preference> response(String mode) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Preference(mode));
    }

    record Preference(String mode) {}
}
