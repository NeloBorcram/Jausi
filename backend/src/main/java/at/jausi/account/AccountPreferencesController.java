package at.jausi.account;

import at.jausi.web.ApiException;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class AccountPreferencesController {
    private static final Set<String> DIETS = Set.of("FLEXIBLE", "VEGETARIAN", "VEGAN");
    private final CurrentAccount currentAccount;
    private final AccountPreferencesService preferences;
    private final boolean enabled;

    AccountPreferencesController(
            CurrentAccount currentAccount,
            AccountPreferencesService preferences,
            @Value("${jausi.profile.enabled:false}") boolean enabled) {
        this.currentAccount = currentAccount;
        this.preferences = preferences;
        this.enabled = enabled;
    }

    @GetMapping("/api/account/preferences")
    ResponseEntity<Preferences> read() {
        long id = currentAccount.id();
        return noStore(enabled ? preferences.read(id) : Preferences.empty(false));
    }

    @PutMapping("/api/account/preferences")
    ResponseEntity<Preferences> replace(@RequestBody JsonNode body) {
        long id = currentAccount.id();
        if (!enabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Profile disabled.", List.of());
        }
        if (body == null
                || !body.isObject()
                || body.size() != 3
                || !body.has("diet")
                || !body.has("preferredCookingMinutes")
                || !body.has("preferredServings")) {
            throw ApiException.validation("other", "INVALID");
        }
        JsonNode value = body.get("diet");
        String diet = null;
        if (!value.isNull()) {
            if (!value.isString() || !DIETS.contains(value.asString())) {
                throw ApiException.validation("diet", "INVALID");
            }
            diet = value.asString();
        }
        return noStore(
                preferences.replace(
                        id,
                        diet,
                        bounded(
                                body.get("preferredCookingMinutes"),
                                "preferredCookingMinutes",
                                240),
                        bounded(body.get("preferredServings"), "preferredServings", 12)));
    }

    private static Integer bounded(JsonNode node, String field, int maximum) {
        if (node.isNull()) return null;
        if (!node.isIntegralNumber()
                || !node.canConvertToInt()
                || node.intValue() < 1
                || node.intValue() > maximum) {
            throw ApiException.validation(field, "OUT_OF_RANGE");
        }
        return node.intValue();
    }

    private static ResponseEntity<Preferences> noStore(Preferences value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }

    record Preferences(
            boolean enabled,
            String diet,
            Integer preferredCookingMinutes,
            Integer preferredServings) {
        static Preferences empty(boolean enabled) {
            return new Preferences(enabled, null, null, null);
        }
    }
}
