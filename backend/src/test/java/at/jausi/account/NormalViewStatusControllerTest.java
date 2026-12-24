package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Set;

class NormalViewStatusControllerTest {
    private static final long ID = 42L;
    private static final long OTHER = 43L;
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final NormalView view = new NormalView();
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    @BeforeEach
    void account() {
        Account account = new Account("normal@example.org", null);
        ReflectionTestUtils.setField(account, "id", ID);
        when(current.get()).thenReturn(account);
    }

    @Test
    void disabledUiDoesNotCheckLiveRolesOrCreateSession() {
        var result = new NormalViewStatusController(current, roles, false).status(request);
        assertThat(result.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(result.getBody())
                .isEqualTo(new NormalViewStatusController.Status(false, false, false, false));
        assertThat(request.getSession(false)).isNull();
        verifyNoInteractions(roles);
    }

    @Test
    void normalUserCannotEnterOrRestoreFromAdvertisedStatus() {
        when(roles.unsuppressedRoles()).thenReturn(Set.of(AppRole.USER));
        var controller = new NormalViewStatusController(current, roles, true);
        assertThat(controller.status(request).getBody())
                .isEqualTo(new NormalViewStatusController.Status(true, false, false, false));
        assertThat(request.getSession(false)).isNull();
        view.enable(request.getSession(), ID);
        assertThat(controller.status(request).getBody())
                .isEqualTo(new NormalViewStatusController.Status(true, true, false, false));
    }

    @Test
    void freshConfirmedPrivilegeCanEnterAndRestoreOnlyItsOwnMarker() {
        when(roles.unsuppressedRoles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var controller = new NormalViewStatusController(current, roles, true);
        assertThat(controller.status(request).getBody())
                .isEqualTo(new NormalViewStatusController.Status(true, false, true, false));
        view.enable(request.getSession(), ID);
        assertThat(controller.status(request).getBody())
                .isEqualTo(new NormalViewStatusController.Status(true, true, false, true));
        assertThat(view.enabled(request.getSession(), ID)).isTrue();
    }

    @Test
    void wrongAccountMarkerNeverAllowsRestoreEvenIfLiveRolesWouldBeElevated() {
        view.enable(request.getSession(), OTHER);
        var controller = new NormalViewStatusController(current, roles, true);
        assertThat(controller.status(request).getBody())
                .isEqualTo(new NormalViewStatusController.Status(true, true, false, false));
        verifyNoInteractions(roles);
        assertThat(view.enabled(request.getSession(), OTHER)).isTrue();
    }

    @Test
    void unconfirmedRoleFailsClosedWithoutChangingSession() {
        view.enable(request.getSession(), ID);
        var controller = new NormalViewStatusController(current, roles, true);
        when(roles.unsuppressedRoles()).thenReturn(Set.of(AppRole.USER));
        assertThat(controller.status(request).getBody())
                .isEqualTo(new NormalViewStatusController.Status(true, true, false, false));
        assertThat(view.enabled(request.getSession(), ID)).isTrue();
    }
}
