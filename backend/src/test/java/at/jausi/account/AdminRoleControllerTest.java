package at.jausi.account;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import at.jausi.web.ApiException;
import java.util.Map;
import org.junit.jupiter.api.Test;

class AdminRoleControllerTest {
    @Test
    void disabledAndMalformedRequestsNeverDispatch() {
        var command = mock(StagingAdminCommand.class);
        assertThatThrownBy(() ->
                        new AdminRoleController((StagingAdminCommand) null)
                                .change(2, Map.of("role", "OWNER", "granted", true)))
                .isInstanceOf(ApiException.class);
        var controller = new AdminRoleController(command);
        for (var body :
                java.util.List.of(
                        Map.<String, Object>of("role", "USER", "granted", true),
                        Map.<String, Object>of("role", "OWNER", "granted", "true"),
                        Map.<String, Object>of("role", "OWNER", "granted", true, "actor", 1)))
            assertThatThrownBy(() -> controller.change(2, body)).isInstanceOf(ApiException.class);
        verifyNoInteractions(command);
    }

    @Test
    void dispatchesOnceAndPreservesUncertainty() {
        var command = mock(StagingAdminCommand.class);
        var controller = new AdminRoleController(command);
        when(command.execute(2, Action.GRANT_ROLE, AppRole.OWNER)).thenReturn(Result.COMPLETE);
        var complete = controller.change(2, Map.of("role", "OWNER", "granted", true));
        assertThat(complete.getBody().outcome()).isEqualTo("COMPLETE");
        assertThat(complete.getHeaders().getCacheControl()).isEqualTo("no-store");
        when(command.execute(2, Action.REVOKE_ROLE, AppRole.ADMIN))
                .thenThrow(new IllegalStateException("private"));
        var pending = controller.change(2, Map.of("role", "ADMIN", "granted", false));
        assertThat(pending.getStatusCode().value()).isEqualTo(202);
        assertThat(pending.getBody().outcome()).isEqualTo("PENDING");
        verify(command).execute(2, Action.GRANT_ROLE, AppRole.OWNER);
        verify(command).execute(2, Action.REVOKE_ROLE, AppRole.ADMIN);
        verifyNoMoreInteractions(command);
    }
}
