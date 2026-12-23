package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Set;
import org.junit.jupiter.api.Test;

class AdminUsersPermissionsTest {
    private final CurrentRoles roles = mock(CurrentRoles.class);

    @Test
    void requiresBothConsoleAndDirectoryFlagsEvenForOwner() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));

        assertFalse(new RolePermissionsController(roles, false, false).permissions().adminUsers());
        assertFalse(new RolePermissionsController(roles, false, true).permissions().adminUsers());
        assertFalse(new RolePermissionsController(roles, true, false).permissions().adminUsers());
        assertTrue(new RolePermissionsController(roles, true, true).permissions().adminUsers());
    }

    @Test
    void onlyOwnerAndAdminGetDirectoryCapability() {
        var controller = new RolePermissionsController(roles, true, true);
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
