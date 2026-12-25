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
import org.springframework.web.bind.annotation.*;

@RestController
class AdminRoleController {
    private final StagingAdminCommand command;

    @Autowired
    AdminRoleController(StagingAdminActionsConfiguration.Runtime runtime) {
        this(runtime.roleCommand());
    }

    AdminRoleController(StagingAdminCommand command) {
        this.command = command;
    }

    @PostMapping("/api/admin/users/{targetId}/roles")
    ResponseEntity<Outcome> change(
            @PathVariable long targetId, @RequestBody Map<String, Object> body) {
        if (command == null) throw denied();
        if (targetId <= 0
                || body == null
                || body.size() != 2
                || !(body.get("granted") instanceof Boolean granted)
                || !(body.get("role") instanceof String name))
            throw ApiException.validation("other", "INVALID");
        final AppRole role;
        try {
            role = AppRole.valueOf(name);
        } catch (IllegalArgumentException invalid) {
            throw ApiException.validation("role", "INVALID");
        }
        if (role == AppRole.USER) throw ApiException.validation("role", "INVALID");
        final Result result;
        try {
            result =
                    command.execute(
                            targetId, granted ? Action.GRANT_ROLE : Action.REVOKE_ROLE, role);
        } catch (RuntimeException uncertain) {
            return response(202, "PENDING");
        }
        if (result == null) return response(202, "PENDING");
        return switch (result) {
            case COMPLETE, CONFIRMED_FAILURE, BUSY -> response(200, result.name());
            case PENDING -> response(202, "PENDING");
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

    private static ResponseEntity<Outcome> response(int status, String value) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new Outcome(value));
    }

    record Outcome(String outcome) {}
}
