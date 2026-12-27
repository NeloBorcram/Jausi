package at.jausi.feature;

import at.jausi.web.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class ExperienceFlagController {
    private final ExperienceFlagService service;
    private final BetaWelcomeDelivery delivery;

    ExperienceFlagController(ExperienceFlagService service, BetaWelcomeDelivery delivery) {
        this.service = service;
        this.delivery = delivery;
    }

    @GetMapping("/api/admin/experience-flags")
    ResponseEntity<List<ExperienceFlagStore.Setting>> read() {
        return noStore(service.readAdmin());
    }

    @PatchMapping("/api/admin/experience-flags/{key}")
    ResponseEntity<ExperienceFlagStore.Setting> change(
            @PathVariable String key, @RequestBody JsonNode body) {
        long revision = revision(body);
        if (!body.has("audience") || !body.get("audience").isString()) throw invalid();
        ExperienceAudience audience;
        try {
            audience = ExperienceAudience.valueOf(body.get("audience").asString());
        } catch (IllegalArgumentException invalid) {
            throw invalid();
        }
        if (audience == ExperienceAudience.SELECTED) {
            if (body.size() != 3 || !body.has("targetIds")) throw invalid();
            return noStore(service.change(key, audience, revision, targets(body.get("targetIds"))));
        }
        if (body.size() != 2 || body.has("targetIds")) throw invalid();
        return noStore(service.change(key, audience, revision));
    }

    @GetMapping("/api/admin/experience-beta")
    ResponseEntity<ExperienceFlagStore.BetaRoster> readBeta() {
        return noStore(service.readBeta());
    }

    @PatchMapping("/api/admin/experience-beta")
    ResponseEntity<ExperienceFlagStore.BetaRoster> changeBeta(@RequestBody JsonNode body) {
        long revision = revision(body);
        boolean notificationRequested = body.has("sendNotification");
        if (body.size() != (notificationRequested ? 3 : 2)
                || !body.has("targetIds")
                || (notificationRequested && !body.get("sendNotification").isBoolean())) {
            throw invalid();
        }
        List<Long> targetIds = targets(body.get("targetIds"));
        if (!notificationRequested || !body.get("sendNotification").asBoolean()) {
            return noStore(service.changeBeta(revision, targetIds));
        }
        // The transactional service proxy commits the membership before an external side effect.
        var change = service.changeBetaWithNotifications(revision, targetIds, true);
        return noStore(
                change.roster()
                        .withNotification(
                                delivery.notifyAdded(change.actor(), change.newlyAdded())));
    }

    @GetMapping("/api/admin/experience-beta/{targetId}/welcome")
    ResponseEntity<BetaWelcomeAttempts.Status> readWelcome(@PathVariable long targetId) {
        return noStore(delivery.status(targetId));
    }

    @PostMapping("/api/admin/experience-beta/{targetId}/welcome")
    ResponseEntity<BetaWelcomeAttempts.Status> sendWelcome(
            @PathVariable long targetId, @RequestBody JsonNode body) {
        if (body == null
                || !body.isObject()
                || body.size() != 2
                || !body.has("requestId")
                || !body.get("requestId").isString()
                || !body.has("confirmDuplicate")
                || !body.get("confirmDuplicate").isBoolean()) {
            throw invalid();
        }
        UUID request;
        try {
            String id = body.get("requestId").asString();
            request = UUID.fromString(id);
            if (!request.toString().equals(id)) throw invalid();
        } catch (IllegalArgumentException malformed) {
            throw invalid();
        }
        return noStore(delivery.send(targetId, request, body.get("confirmDuplicate").asBoolean()));
    }

    private static long revision(JsonNode body) {
        if (body == null
                || !body.isObject()
                || !body.has("revision")
                || !body.get("revision").isIntegralNumber()
                || !body.get("revision").canConvertToLong()) {
            throw invalid();
        }
        return body.get("revision").asLong();
    }

    private static List<Long> targets(JsonNode value) {
        if (value == null || !value.isArray() || value.size() > ExperienceFlagService.MAX_TARGETS) {
            throw invalid();
        }
        var result = new ArrayList<Long>();
        for (int i = 0; i < value.size(); i++) {
            var id = value.get(i);
            if (!id.isIntegralNumber() || !id.canConvertToLong()) throw invalid();
            result.add(id.asLong());
        }
        return List.copyOf(result);
    }

    private static ApiException invalid() {
        return ApiException.validation("other", "INVALID");
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
