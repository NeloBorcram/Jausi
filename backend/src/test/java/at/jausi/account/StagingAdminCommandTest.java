package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.RestController;

class StagingAdminCommandTest {
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final AdminActionCoordinator coordinator = mock(AdminActionCoordinator.class);
    private final Account account = mock(Account.class);
    private final StagingAdminCommand command =
            new StagingAdminCommand(current, roles, coordinator);

    @Test
    void ownerDispatchesExactlyOnceWithSessionActorAndFreshOperationId() {
        ready(Set.of(AppRole.USER, AppRole.OWNER));
        when(coordinator.execute(
                        any(UUID.class), eq(4L), eq(8L), eq(Action.GRANT_ROLE), eq(AppRole.DEV)))
                .thenReturn(Result.COMPLETE, Result.BUSY);
        assertEquals(Result.COMPLETE, command.execute(8L, Action.GRANT_ROLE, AppRole.DEV));
        assertEquals(Result.BUSY, command.execute(8L, Action.GRANT_ROLE, AppRole.DEV));
        var ids = ArgumentCaptor.forClass(UUID.class);
        verify(coordinator, times(2))
                .execute(ids.capture(), eq(4L), eq(8L), eq(Action.GRANT_ROLE), eq(AppRole.DEV));
        assertNotNull(ids.getAllValues().getFirst());
        assertNotEquals(ids.getAllValues().getFirst(), ids.getAllValues().getLast());
    }

    @Test
    void anonymousUnlinkedOrMalformedAccountsCannotDispatch() {
        when(current.get()).thenThrow(new IllegalStateException("synthetic outage"));
        assertEquals(Result.UNAVAILABLE, command.execute(8L, Action.SUSPEND, null));
        doReturn(null, account).when(current).get();
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));
        when(account.isLinked()).thenReturn(true);
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));
        verifyNoInteractions(coordinator);
    }

    @Test
    void basicNormalViewModeratorAndDevCannotDispatch() {
        ready(Set.of(AppRole.USER));
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));
        when(roles.sensitiveRoles())
                .thenReturn(Set.of(AppRole.USER, AppRole.MODERATOR, AppRole.DEV));
        assertEquals(Result.DENIED, command.execute(8L, Action.RESUME, null));
        when(roles.sensitiveRoles()).thenReturn(Set.of(AppRole.OWNER));
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));
        verifyNoInteractions(coordinator);
    }

    @Test
    void adminMayRequestSupportButCannotGrantOrRevokeDev() {
        ready(Set.of(AppRole.USER, AppRole.ADMIN));
        when(coordinator.execute(any(UUID.class), eq(4L), eq(8L), eq(Action.SUSPEND), isNull()))
                .thenReturn(Result.DENIED);
        assertEquals(Result.DENIED, command.execute(8L, Action.GRANT_ROLE, AppRole.DEV));
        assertEquals(Result.DENIED, command.execute(8L, Action.REVOKE_ROLE, AppRole.DEV));
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, null));
        verify(coordinator).execute(any(UUID.class), eq(4L), eq(8L), eq(Action.SUSPEND), isNull());
        verifyNoMoreInteractions(coordinator);
    }

    @Test
    void adminMayRequestModeratorChangeForCoordinatorAuthorization() {
        ready(Set.of(AppRole.USER, AppRole.ADMIN));
        when(coordinator.execute(
                        any(UUID.class),
                        eq(4L),
                        eq(8L),
                        eq(Action.GRANT_ROLE),
                        eq(AppRole.MODERATOR)))
                .thenReturn(Result.COMPLETE);
        assertEquals(Result.COMPLETE, command.execute(8L, Action.GRANT_ROLE, AppRole.MODERATOR));
        verify(coordinator)
                .execute(
                        any(UUID.class),
                        eq(4L),
                        eq(8L),
                        eq(Action.GRANT_ROLE),
                        eq(AppRole.MODERATOR));
    }

    @Test
    void invalidCommandsAndUnverifiableMailDoNotReserveAnOperation() {
        ready(Set.of(AppRole.USER, AppRole.OWNER));
        assertEquals(Result.DENIED, command.execute(0L, Action.SUSPEND, null));
        assertEquals(Result.DENIED, command.execute(4L, Action.SUSPEND, null));
        assertEquals(Result.DENIED, command.execute(8L, null, null));
        assertEquals(Result.DENIED, command.execute(8L, Action.GRANT_ROLE, null));
        assertEquals(Result.DENIED, command.execute(8L, Action.REVOKE_ROLE, AppRole.USER));
        assertEquals(Result.DENIED, command.execute(8L, Action.SUSPEND, AppRole.DEV));
        assertEquals(Result.DENIED, command.execute(8L, Action.SEND_VERIFICATION_EMAIL, null));
        assertEquals(Result.DENIED, command.execute(8L, Action.SEND_PASSWORD_RESET, null));
        verifyNoInteractions(coordinator);
    }

    @Test
    void unavailableRoleSourceCannotDispatch() {
        ready(Set.of(AppRole.USER, AppRole.OWNER));
        when(roles.sensitiveRoles()).thenThrow(new IllegalStateException("synthetic outage"));
        assertEquals(Result.UNAVAILABLE, command.execute(8L, Action.SUSPEND, null));
        doReturn(null).when(roles).sensitiveRoles();
        assertEquals(Result.UNAVAILABLE, command.execute(8L, Action.SUSPEND, null));
        verifyNoInteractions(coordinator);
    }

    @Test
    void unexpectedCoordinatorFailureIsPendingAndNeverRetried() {
        ready(Set.of(AppRole.USER, AppRole.OWNER));
        when(coordinator.execute(any(UUID.class), eq(4L), eq(8L), eq(Action.RESUME), isNull()))
                .thenThrow(new IllegalStateException("synthetic provider detail"));
        assertEquals(Result.PENDING, command.execute(8L, Action.RESUME, null));
        verify(coordinator).execute(any(UUID.class), eq(4L), eq(8L), eq(Action.RESUME), isNull());
    }

    @Test
    void commandHasNoComponentOrControllerRegistration() {
        assertNull(StagingAdminCommand.class.getAnnotation(Component.class));
        assertNull(StagingAdminCommand.class.getAnnotation(RestController.class));
    }

    private void ready(Set<AppRole> effective) {
        when(current.get()).thenReturn(account);
        when(account.getId()).thenReturn(4L);
        when(account.isLinked()).thenReturn(true);
        when(roles.sensitiveRoles()).thenReturn(effective);
    }
}
