package at.jausi.account;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import at.jausi.audit.AuditService;
import at.jausi.web.ApiException;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AdminRecoveryControllerTest {
    @Test
    void defaultDisabledDoesNotReadOrRetry() {
        var roles = mock(CurrentRoles.class);
        var store = mock(LinkedDeletionStore.class);
        var service = mock(LinkedDeletionService.class);
        var controller =
                new AdminRecoveryController(
                        roles,
                        mock(CurrentAccount.class),
                        mock(AuditService.class),
                        mock(AdminActionLedgerRepository.class),
                        store,
                        mock(LinkedDeletionEventRepository.class),
                        new LinkedDeletionConfiguration.Runtime(service),
                        false,
                        false);
        assertThatThrownBy(controller::snapshot).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> controller.retry(UUID.randomUUID(), Map.of("confirmed", true)))
                .isInstanceOf(ApiException.class);
        verifyNoInteractions(roles, store, service);
    }

    @Test
    void retryRequiresOwnerConfirmationAndFrozenOperationThenDoesNotRetryUnknownResult() {
        var roles = mock(CurrentRoles.class);
        var current = mock(CurrentAccount.class);
        when(current.id()).thenReturn(7L);
        var service = mock(LinkedDeletionService.class);
        var controller =
                new AdminRecoveryController(
                        roles,
                        current,
                        mock(AuditService.class),
                        mock(AdminActionLedgerRepository.class),
                        mock(LinkedDeletionStore.class),
                        mock(LinkedDeletionEventRepository.class),
                        new LinkedDeletionConfiguration.Runtime(service),
                        true,
                        true);
        var id = UUID.randomUUID();
        assertThatThrownBy(() -> controller.retry(id, Map.of("confirmed", false)))
                .isInstanceOf(ApiException.class);
        verifyNoInteractions(service);
        when(service.retry(id, 7L)).thenThrow(new IllegalStateException("private"));
        assertThat(controller.retry(id, Map.of("confirmed", true)).getBody().outcome())
                .isEqualTo("PENDING");
        verify(roles, atLeastOnce()).requireAny(AppRole.OWNER);
        verify(service).retry(id, 7L);
        verifyNoMoreInteractions(service);
    }
}
