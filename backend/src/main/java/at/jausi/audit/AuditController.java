package at.jausi.audit;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AuditController {
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final AuditService audit;
    private final boolean enabled;

    AuditController(
            CurrentAccount current,
            CurrentRoles roles,
            AuditService audit,
            @Value("#{${jausi.experience.full:false} or ${jausi.admin.audit.enabled:false}}")
                    boolean enabled) {
        this.current = current;
        this.roles = roles;
        this.audit = audit;
        this.enabled = enabled;
    }

    @GetMapping("/api/admin/audit")
    List<AuditEvent> recent() {
        long actor = current.id();
        if (!enabled) throw denied();

        Set<AppRole> effective = roles.roles();
        List<AuditEvent> events;
        if (effective.contains(AppRole.ADMIN) || effective.contains(AppRole.OWNER)) {
            events = audit.recentAll();
        } else if (effective.contains(AppRole.MODERATOR)) {
            events = audit.recentFor(actor);
        } else {
            // Avoid allowing ordinary accounts to flood the audit store.
            if (effective.contains(AppRole.DEV)) {
                audit.append(actor, AuditAction.AUDIT_READ, null, AuditOutcome.DENIED);
            }
            throw denied();
        }

        // If recording the privileged operation fails, nothing is returned.
        audit.append(actor, AuditAction.AUDIT_READ, null, AuditOutcome.SUCCESS);
        return events;
    }

    private static ApiException denied() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }
}
