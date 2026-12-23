package at.jausi.account;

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
    private final boolean enabled;

    AdminUserDirectoryController(
            CurrentRoles roles,
            AdminUserDirectory directory,
            @Value("#{${jausi.admin.console.enabled:false} and ${jausi.admin.users.enabled:false}}")
                    boolean enabled) {
        this.roles = roles;
        this.directory = directory;
        this.enabled = enabled;
    }

    @GetMapping("/api/admin/users")
    AdminUserDirectory.Result users(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "25") int limit) {
        if (!enabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
        }
        roles.requireAny(AppRole.OWNER, AppRole.ADMIN);
        String query = q.strip();
        if (query.length() < 2) throw ApiException.validation("q", "TOO_SHORT");
        if (query.length() > 254) throw ApiException.validation("q", "TOO_LONG");
        if (query.chars().anyMatch(Character::isISOControl)) {
            throw ApiException.validation("q", "INVALID_CHARACTERS");
        }
        if (limit < 1 || limit > 50) throw ApiException.validation("limit", "INVALID");
        return directory.search(query, limit);
    }
}
