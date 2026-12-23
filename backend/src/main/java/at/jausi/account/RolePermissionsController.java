package at.jausi.account;

import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class RolePermissionsController {
    private static final Set<AppRole> CONSOLE_ROLES =
            Set.of(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR, AppRole.DEV);

    private final CurrentRoles current;
    private final boolean adminConsoleEnabled;

    RolePermissionsController(
            CurrentRoles current,
            @Value("${jausi.admin.console.enabled:false}") boolean adminConsoleEnabled) {
        this.current = current;
        this.adminConsoleEnabled = adminConsoleEnabled;
    }

    @GetMapping("/api/auth/permissions")
    Permissions permissions() {
        Set<AppRole> effectiveRoles = current.roles();
        boolean adminConsole =
                adminConsoleEnabled && effectiveRoles.stream().anyMatch(CONSOLE_ROLES::contains);
        return new Permissions(effectiveRoles.stream().sorted().toList(), adminConsole);
    }

    record Permissions(List<AppRole> roles, boolean adminConsole) {}
}
