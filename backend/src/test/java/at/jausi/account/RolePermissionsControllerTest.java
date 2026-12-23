package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Set;
import org.junit.jupiter.api.Test;

class RolePermissionsControllerTest {
    private final CurrentRoles roles = mock(CurrentRoles.class);

    @Test
    void consoleFlagOffDeniesEvenOwner() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        assertFalse(new RolePermissionsController(roles, false).permissions().adminConsole());
    }

    @Test
    void flagOnDoesNotGrantConsoleToOrdinaryUsers() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertFalse(new RolePermissionsController(roles, true).permissions().adminConsole());
    }

    @Test
    void flagAndEachExplicitEffectiveRolePermitConsole() {
        for (AppRole role : Set.of(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR, AppRole.DEV)) {
            when(roles.roles()).thenReturn(Set.of(AppRole.USER, role));
            assertTrue(new RolePermissionsController(roles, true).permissions().adminConsole());
        }
    }
}
