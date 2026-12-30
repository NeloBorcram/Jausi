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
class CookingLayoutController {
    private final CookingLayoutService service;

    CookingLayoutController(CookingLayoutService service) {
        this.service = service;
    }

    @GetMapping("/api/cooking-layout")
    ResponseEntity<CookingLayoutService.View> read() {
        return noStore(service.read(false));
    }

    @GetMapping("/api/admin/cooking-layout")
    ResponseEntity<CookingLayoutService.View> admin() {
        return noStore(service.read(true));
    }

    @PutMapping("/api/admin/cooking-layout")
    ResponseEntity<CookingLayoutService.View> update(@RequestBody JsonNode body) {
        if (body == null
                || !body.isObject()
                || body.size() != 2
                || !body.path("revision").isIntegralNumber()
                || !body.path("revision").canConvertToLong()
                || !body.path("layout").isTextual())
            throw ApiException.validation("other", "INVALID");
        CookingLayoutService.Layout layout;
        try {
            layout = CookingLayoutService.Layout.valueOf(body.path("layout").asString());
        } catch (IllegalArgumentException ex) {
            throw ApiException.validation("other", "INVALID");
        }
        return noStore(service.change(layout, body.path("revision").longValue()));
    }

    private static <T> ResponseEntity<T> noStore(T value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }
}
