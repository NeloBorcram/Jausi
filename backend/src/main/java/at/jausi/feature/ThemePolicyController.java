package at.jausi.feature;

import at.jausi.web.ApiException;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.JsonNode;

@RestController
class ThemePolicyController {
    private final ThemePolicyService service;

    ThemePolicyController(ThemePolicyService service) {
        this.service = service;
    }

    @GetMapping("/api/theme-policy")
    ResponseEntity<ThemePolicy> publicPolicy() {
        return noStore(service.read());
    }

    @GetMapping("/api/admin/theme-policy")
    ResponseEntity<ThemePolicyService.AdminView> adminPolicy() {
        return noStore(service.readAdmin());
    }

    @PutMapping("/api/admin/theme-policy")
    ResponseEntity<ThemePolicyService.AdminView> change(@RequestBody JsonNode body) {
        if (body == null
                || !body.isObject()
                || body.size() != 3
                || !body.has("theme")
                || !(body.get("theme").isNull() || body.get("theme").isString())
                || !body.has("mode")
                || !body.get("mode").isString()
                || !body.has("revision")
                || !body.get("revision").isIntegralNumber()
                || !body.get("revision").canConvertToLong()) {
            throw ApiException.validation("other", "INVALID");
        }
        return noStore(
                service.change(
                        new ThemePolicy(
                                body.get("theme").isNull() ? null : body.get("theme").asString(),
                                body.get("mode").asString(),
                                body.get("revision").asLong())));
    }

    private static <T> ResponseEntity<T> noStore(T response) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response);
    }
}
