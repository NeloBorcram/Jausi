package at.jausi.account;

import at.jausi.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Explicit protected-staging opt-in only; does not revoke identity-provider sessions. */
@RestController
class PersonalSessionRevocationController {
    private final CurrentAccount current;
    private final PersonalSessionRevocation revocation;
    private final boolean enabled;

    @Autowired
    PersonalSessionRevocationController(
            CurrentAccount current,
            PersonalSessionRevocation revocation,
            @Value("${jausi.sessions.revocation-enabled:false}") boolean enabled,
            @Value("${jausi.deployment.environment:UNKNOWN}") String environment,
            @Value("${jausi.deployment.protected-staging:false}") boolean protectedStaging,
            @Value("${jausi.sessions.production-approved:false}") boolean productionApproved) {
        this.current = current;
        this.revocation = revocation;
        this.enabled = permitted(enabled, environment, protectedStaging, productionApproved);
    }

    PersonalSessionRevocationController(
            CurrentAccount current,
            PersonalSessionRevocation revocation,
            boolean enabled,
            String environment,
            boolean protectedStaging) {
        this(current, revocation, enabled, environment, protectedStaging, false);
    }

    static boolean permitted(boolean enabled, String environment, boolean protectedStaging) {
        return permitted(enabled, environment, protectedStaging, false);
    }

    static boolean permitted(
            boolean enabled,
            String environment,
            boolean protectedStaging,
            boolean productionApproved) {
        return enabled
                && (("STAGING".equals(environment) && protectedStaging)
                        || ("PRODUCTION".equals(environment)
                                && !protectedStaging
                                && productionApproved));
    }

    @PostMapping("/api/account/sessions/revoke-others")
    ResponseEntity<Revoked> revoke(
            @RequestBody Map<String, Object> body, HttpServletRequest request) {
        if (!enabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
        }
        if (body == null || !body.isEmpty()) throw ApiException.validation("body", "INVALID");
        Account account = current.get();
        try {
            int count = revocation.revokeOthers(account, request);
            if (count < 0 || count > 100) throw new IllegalStateException();
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .body(new Revoked(count));
        } catch (RuntimeException unconfirmed) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "INTERNAL",
                    "Session revocation not confirmed.",
                    List.of());
        }
    }

    record Revoked(int revokedCount) {}
}
