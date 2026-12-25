package at.jausi.account;

import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import at.jausi.web.ApiException;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Narrow opt-in staging route. The command owns authorization, intent and state verification. */
@RestController
class AdminAccountStatusController {
    private final StagingAdminCommand command;
    private final boolean enabled;
    private final boolean protectedStaging;

    @Autowired
    AdminAccountStatusController(StagingAdminActionsConfiguration.Runtime runtime) {
        this(runtime.command(), runtime.enabled(), runtime.enabled());
    }

    AdminAccountStatusController(
            StagingAdminCommand command, boolean enabled, boolean protectedStaging) {
        this.command = command;
        this.enabled = enabled;
        this.protectedStaging = protectedStaging;
    }

    @PostMapping("/api/admin/users/{targetId}/status")
    ResponseEntity<Outcome> change(
            @PathVariable long targetId, @RequestBody Map<String, Object> body) {
        if (!enabled || !protectedStaging || command == null) throw denied();
        if (targetId <= 0
                || body == null
                || body.size() != 1
                || !(body.get("enabled") instanceof Boolean state)) {
            throw ApiException.validation("other", "INVALID");
        }
        final Result result;
        try {
            result = command.execute(targetId, state ? Action.RESUME : Action.SUSPEND, null);
        } catch (RuntimeException uncertain) {
            return response(202, "PENDING");
        }
        if (result == null) return response(202, "PENDING");
        return switch (result) {
            case COMPLETE -> response(200, "COMPLETE");
            case CONFIRMED_FAILURE -> response(200, "CONFIRMED_FAILURE");
            case PENDING -> response(202, "PENDING");
            case BUSY -> response(200, "BUSY");
            case DENIED -> throw denied();
            case UNAVAILABLE ->
                    throw new ApiException(
                            HttpStatus.SERVICE_UNAVAILABLE,
                            "INTERNAL",
                            "Administrative source unavailable.",
                            List.of());
        };
    }

    private static ApiException denied() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }

    private static ResponseEntity<Outcome> response(int status, String outcome) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new Outcome(outcome));
    }

    record Outcome(String outcome) {}
}
