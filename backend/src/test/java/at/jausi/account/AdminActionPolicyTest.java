package at.jausi.account;

import static at.jausi.account.AdminActionPolicy.Action.*;
import static at.jausi.account.AppRole.*;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Set;
import org.junit.jupiter.api.Test;

class AdminActionPolicyTest {
    private static final Set<AppRole> MEMBER = Set.of(USER);
    private static final Set<AppRole> SUPPORT = Set.of(USER, ADMIN);
    private static final Set<AppRole> OWNERSHIP = Set.of(USER, OWNER);

    @Test
    void supportCanManageOrdinaryMemberButNotPrivilegedAccountsOrRoles() {
        assertTrue(AdminActionPolicy.permitted(1, SUPPORT, 2, MEMBER, true, SUSPEND, null, 2));
        assertTrue(AdminActionPolicy.permitted(1, SUPPORT, 2, MEMBER, false, RESUME, null, 2));
        assertTrue(
                AdminActionPolicy.permitted(
                        1, SUPPORT, 2, MEMBER, true, SEND_VERIFICATION_EMAIL, null, 2));
        assertTrue(
                AdminActionPolicy.permitted(
                        1, SUPPORT, 2, MEMBER, true, SEND_PASSWORD_RESET, null, 2));
        for (Set<AppRole> roles :
                Set.of(SUPPORT, OWNERSHIP, Set.of(USER, DEV), Set.of(USER, MODERATOR))) {
            assertFalse(AdminActionPolicy.permitted(1, SUPPORT, 2, roles, true, SUSPEND, null, 3));
        }
        assertFalse(AdminActionPolicy.permitted(1, SUPPORT, 2, MEMBER, true, GRANT_ROLE, ADMIN, 2));
    }

    @Test
    void adminCanManageModeratorOnlyOnOrdinaryOrModeratorAccounts() {
        var moderator = Set.of(USER, MODERATOR);
        assertTrue(
                AdminActionPolicy.permitted(1, SUPPORT, 2, MEMBER, true, GRANT_ROLE, MODERATOR, 1));
        assertTrue(
                AdminActionPolicy.permitted(
                        1, SUPPORT, 2, moderator, true, REVOKE_ROLE, MODERATOR, 1));
        for (AppRole elevated : Set.of(OWNER, ADMIN, DEV)) {
            assertFalse(
                    AdminActionPolicy.permitted(
                            1, SUPPORT, 2, MEMBER, true, GRANT_ROLE, elevated, 1));
            assertFalse(
                    AdminActionPolicy.permitted(
                            1,
                            SUPPORT,
                            2,
                            Set.of(USER, MODERATOR, elevated),
                            true,
                            REVOKE_ROLE,
                            MODERATOR,
                            1));
        }
        assertFalse(
                AdminActionPolicy.permitted(1, SUPPORT, 1, MEMBER, true, GRANT_ROLE, MODERATOR, 1));
        assertFalse(
                AdminActionPolicy.permitted(
                        1, SUPPORT, 2, MEMBER, false, GRANT_ROLE, MODERATOR, 1));
        assertFalse(
                AdminActionPolicy.permitted(
                        1, moderator, 2, MEMBER, true, GRANT_ROLE, MODERATOR, 1));
    }

    @Test
    void neverAllowSelfActionOrMalformedActorAndTarget() {
        assertFalse(
                AdminActionPolicy.permitted(1, OWNERSHIP, 1, OWNERSHIP, true, SUSPEND, null, 3));
        assertFalse(AdminActionPolicy.permitted(1, MEMBER, 2, MEMBER, true, SUSPEND, null, 3));
        assertFalse(
                AdminActionPolicy.permitted(1, Set.of(OWNER), 2, MEMBER, true, SUSPEND, null, 3));
        assertFalse(
                AdminActionPolicy.permitted(
                        1, OWNERSHIP, 2, Set.of(ADMIN), true, SUSPEND, null, 3));
        assertFalse(AdminActionPolicy.permitted(1, null, 2, MEMBER, true, SUSPEND, null, 3));
        assertFalse(AdminActionPolicy.permitted(1, OWNERSHIP, 2, null, true, SUSPEND, null, 3));
        assertFalse(AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, null, null, 3));
    }

    @Test
    void roleChangesRequireOwnerAndValidTargetAndRole() {
        assertTrue(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, GRANT_ROLE, ADMIN, 1));
        assertTrue(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, SUPPORT, true, REVOKE_ROLE, ADMIN, 1));
        assertFalse(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, SUPPORT, true, GRANT_ROLE, ADMIN, 2));
        assertFalse(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, REVOKE_ROLE, ADMIN, 2));
        assertFalse(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, false, GRANT_ROLE, ADMIN, 2));
        assertFalse(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, REVOKE_ROLE, USER, 2));
        assertFalse(
                AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, GRANT_ROLE, null, 2));
        assertFalse(AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, SUSPEND, ADMIN, 2));
    }

    @Test
    void lastEnabledOwnerIsProtectedEvenIfOwnerCountIsUnknown() {
        for (int count : new int[] {-1, 0, 1}) {
            assertFalse(
                    AdminActionPolicy.permitted(
                            1, OWNERSHIP, 2, OWNERSHIP, true, SUSPEND, null, count));
            assertFalse(
                    AdminActionPolicy.permitted(
                            1, OWNERSHIP, 2, OWNERSHIP, true, REVOKE_ROLE, OWNER, count));
        }
        assertTrue(AdminActionPolicy.permitted(1, OWNERSHIP, 2, OWNERSHIP, true, SUSPEND, null, 2));
        assertTrue(
                AdminActionPolicy.permitted(
                        1, OWNERSHIP, 2, OWNERSHIP, true, REVOKE_ROLE, OWNER, 2));
    }

    @Test
    void lifecycleAndNotificationActionsRequireExpectedEnabledState() {
        assertFalse(AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, false, SUSPEND, null, 2));
        assertFalse(AdminActionPolicy.permitted(1, OWNERSHIP, 2, MEMBER, true, RESUME, null, 2));
        assertFalse(
                AdminActionPolicy.permitted(
                        1, OWNERSHIP, 2, MEMBER, false, SEND_PASSWORD_RESET, null, 2));
        assertFalse(
                AdminActionPolicy.permitted(
                        1, OWNERSHIP, 2, MEMBER, false, SEND_VERIFICATION_EMAIL, null, 2));
    }
}
