package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;

import java.util.Set;

class AdminUsersPermissionsTest {
    private final CurrentRoles roles = mock(CurrentRoles.class);

    @Test
    void requiresConsoleDirectoryAndAuditFlagsEvenForOwner() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));

        for (boolean console : java.util.List.of(false, true)) {
            for (boolean users : java.util.List.of(false, true)) {
                for (boolean audit : java.util.List.of(false, true)) {
                    var permissions =
                            new RolePermissionsController(roles, console, users, audit)
                                    .permissions();
                    if (console && users && audit) {
                        assertTrue(permissions.adminUsers());
                    } else {
                        assertFalse(permissions.adminUsers());
                    }
                    // Changing directory audit gating must not suppress the non-directory console.
                    if (console) {
                        assertTrue(permissions.adminConsole());
                    } else {
                        assertFalse(permissions.adminConsole());
                    }
                }
            }
        }
    }

    @Test
    void onlyOwnerAndAdminGetDirectoryCapability() {
        var controller = new RolePermissionsController(roles, true, true, true);
        for (var role : AppRole.values()) {
            when(roles.roles()).thenReturn(Set.of(role));
            if (role == AppRole.ADMIN || role == AppRole.OWNER) {
                assertTrue(controller.permissions().adminUsers());
            } else {
                assertFalse(controller.permissions().adminUsers());
            }
        }
    }
}
