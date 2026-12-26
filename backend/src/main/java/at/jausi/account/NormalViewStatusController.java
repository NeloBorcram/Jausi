package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** UI status only. The existing POST independently authorizes any restoration. */
@RestController
class NormalViewStatusController {
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final boolean available;
    private final NormalView normal = new NormalView();

    NormalViewStatusController(
            CurrentAccount current,
            CurrentRoles roles,
            @Value("#{${jausi.experience.full:false} or ${jausi.admin.console.enabled:false}}")
                    boolean available) {
        this.current = current;
        this.roles = roles;
        this.available = available;
    }

    @GetMapping("/api/auth/normal-view")
    ResponseEntity<Status> status(HttpServletRequest request) {
        long sessionOwnerId = current.get().getId();
        var session = request.getSession(false);
        boolean enabled = normal.enabled(session, sessionOwnerId);
        // Never advertise a restore for a malformed or mismatched marker.
        // Query live privileges only when the UI is explicitly enabled.
        boolean elevated =
                available
                        && (!enabled || normal.owned(session, sessionOwnerId))
                        && roles.unsuppressedRoles().stream()
                                .anyMatch(role -> role != AppRole.USER);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new Status(available, enabled, !enabled && elevated, enabled && elevated));
    }

    record Status(boolean available, boolean enabled, boolean canEnter, boolean canRestore) {}
}
