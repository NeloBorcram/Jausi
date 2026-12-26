package at.jausi.account;

import at.jausi.feature.ExperienceFlagBoundary;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class RolePermissionsController {
    private static final Set<AppRole> CONSOLE_ROLES =
            Set.of(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR, AppRole.DEV);

    private final CurrentRoles current;
    private final boolean adminConsoleEnabled;
    private final boolean adminUsersEnabled;
    private final boolean adminAuditEnabled;
    private final boolean adminActionsEnabled;
    private final boolean adminRolesEnabled;
    private final boolean adminOperationsEnabled;
    private final ExperienceFlagBoundary experienceFlags;

    @Autowired
    RolePermissionsController(
            CurrentRoles current,
            @Value("#{${jausi.experience.full:false} or ${jausi.admin.console.enabled:false}}")
                    boolean adminConsoleEnabled,
            @Value("#{${jausi.experience.full:false} or ${jausi.admin.users.enabled:false}}")
                    boolean adminUsersEnabled,
            @Value("#{${jausi.experience.full:false} or ${jausi.admin.audit.enabled:false}}")
                    boolean adminAuditEnabled,
            StagingAdminActionsConfiguration.Runtime actions,
            @Value("#{${jausi.experience.full:false} or ${jausi.admin.operations.enabled:false}}")
                    boolean operations,
            ExperienceFlagBoundary experienceFlags) {
        this.current = current;
        this.adminConsoleEnabled = adminConsoleEnabled;
        this.adminUsersEnabled = adminUsersEnabled;
        this.adminAuditEnabled = adminAuditEnabled;
        this.adminActionsEnabled = actions.enabled();
        this.adminRolesEnabled = actions.rolesEnabled();
        this.adminOperationsEnabled = operations;
        this.experienceFlags = experienceFlags;
    }

    RolePermissionsController(
            CurrentRoles current,
            boolean console,
            boolean users,
            boolean audit,
            StagingAdminActionsConfiguration.Runtime actions) {
        this(current, console, users, audit, actions, false, null);
    }

    RolePermissionsController(CurrentRoles current, boolean console, boolean users, boolean audit) {
        this(current, console, users, audit, StagingAdminActionsConfiguration.Runtime.disabled());
    }

    RolePermissionsController(CurrentRoles current, boolean adminConsoleEnabled) {
        this(current, adminConsoleEnabled, false, false);
    }

    @GetMapping("/api/auth/permissions")
    Permissions permissions() {
        Set<AppRole> effectiveRoles = current.roles();
        boolean adminConsole =
                adminConsoleEnabled && effectiveRoles.stream().anyMatch(CONSOLE_ROLES::contains);
        boolean adminUsers =
                adminConsole
                        && adminUsersEnabled
                        && adminAuditEnabled
                        && (effectiveRoles.contains(AppRole.OWNER)
                                || effectiveRoles.contains(AppRole.ADMIN));
        Set<AppRole> sensitive =
                adminUsers && (adminActionsEnabled || adminRolesEnabled)
                        ? current.sensitiveRoles()
                        : Set.of();
        boolean canModifyAccounts =
                sensitive.contains(AppRole.OWNER) || sensitive.contains(AppRole.ADMIN);
        return new Permissions(
                effectiveRoles.stream().sorted().toList(),
                adminConsole,
                adminUsers,
                adminUsers && adminActionsEnabled && canModifyAccounts,
                adminUsers && adminRolesEnabled && sensitive.contains(AppRole.OWNER),
                adminUsers && adminOperationsEnabled && effectiveRoles.contains(AppRole.OWNER),
                adminConsole
                        && (effectiveRoles.contains(AppRole.OWNER)
                                || effectiveRoles.contains(AppRole.ADMIN))
                        && experienceFlags != null
                        && experienceFlags.anyEnabled(),
                adminUsers
                        && effectiveRoles.contains(AppRole.USER)
                        && experienceFlags != null
                        && experienceFlags.adminTargetingEnabled());
    }

    record Permissions(
            List<AppRole> roles,
            boolean adminConsole,
            boolean adminUsers,
            boolean adminActions,
            boolean adminRoles,
            boolean adminOperations,
            boolean adminExperienceFlags,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean adminExperienceTargets) {}
}
