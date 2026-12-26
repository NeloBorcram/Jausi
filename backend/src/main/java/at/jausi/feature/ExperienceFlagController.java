package at.jausi.feature;

import at.jausi.web.ApiException;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class ExperienceFlagController {
    private final ExperienceFlagService service;

    ExperienceFlagController(ExperienceFlagService service) {
        this.service = service;
    }

    @GetMapping("/api/admin/experience-flags")
    ResponseEntity<List<ExperienceFlagStore.Setting>> read() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.readAdmin());
    }

    @PatchMapping("/api/admin/experience-flags/{key}")
    ResponseEntity<ExperienceFlagStore.Setting> change(
            @PathVariable String key, @RequestBody JsonNode body) {
        if (body == null
                || !body.isObject()
                || body.size() != 2
                || !body.has("audience")
                || !body.get("audience").isString()
                || !body.has("revision")
                || !body.get("revision").isIntegralNumber()
                || !body.get("revision").canConvertToLong()) {
            throw ApiException.validation("other", "INVALID");
        }
        ExperienceAudience audience;
        try {
            audience = ExperienceAudience.valueOf(body.get("audience").asString());
        } catch (IllegalArgumentException invalid) {
            throw ApiException.validation("other", "INVALID");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(service.change(key, audience, body.get("revision").asLong()));
    }
}
