package at.jausi.account;

import at.jausi.audit.AuditAction;
import at.jausi.audit.AuditOutcome;
import at.jausi.audit.AuditService;
import at.jausi.web.ApiException;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AdminUserDirectoryController {
    private final CurrentRoles roles;
    private final AdminUserDirectory directory;
    private final CurrentAccount current;
    private final AuditService audit;
    private final boolean enabled;

    AdminUserDirectoryController(
            CurrentRoles roles,
            AdminUserDirectory directory,
            CurrentAccount current,
            AuditService audit,
            @Value(
                            "#{${jausi.experience.full:false} or (${jausi.admin.console.enabled:false} and"
                                    + " ${jausi.admin.users.enabled:false} and"
                                    + " ${jausi.admin.audit.enabled:false})}")
                    boolean enabled) {
        this.roles = roles;
        this.directory = directory;
        this.current = current;
        this.audit = audit;
        this.enabled = enabled;
    }

    @GetMapping("/api/admin/users")
    AdminUserDirectory.Result users(
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "25") int limit) {
        if (!enabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
        }
        roles.requireAny(AppRole.OWNER, AppRole.ADMIN);
        if (q == null) roles.requireAny(AppRole.OWNER);
        String query = q == null ? null : q.strip();
        if (query != null) {
            if (query.length() < 2) throw ApiException.validation("q", "TOO_SHORT");
            if (query.length() > 254) throw ApiException.validation("q", "TOO_LONG");
            if (query.chars().anyMatch(Character::isISOControl)) {
                throw ApiException.validation("q", "INVALID_CHARACTERS");
            }
        }
        if (limit < 1 || limit > 50) throw ApiException.validation("limit", "INVALID");
        long actor = current.id();
        var result = directory.search(query, limit);
        try {
            audit.append(actor, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
        } catch (RuntimeException unavailable) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "INTERNAL",
                    "User directory unavailable.",
                    List.of());
        }
        return result;
    }
}
