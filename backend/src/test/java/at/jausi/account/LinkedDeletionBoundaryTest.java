package at.jausi.account;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import tools.jackson.databind.json.JsonMapper;

class LinkedDeletionBoundaryTest {
    @Test
    void missingAnyActivationGateDoesNotCreateAMutatingRuntime() {
        var runtime =
                new LinkedDeletionConfiguration()
                        .linkedDeletionRuntime(
                                new MockEnvironment(),
                                mock(LinkedDeletionStore.class),
                                mock(AccountRepository.class),
                                mock(AccountService.class),
                                mock(IdentitySessionStatus.class),
                                mock(LiveRoleSource.class),
                                JsonMapper.builder().build());
        assertThat(runtime.enabled()).isFalse();
    }

    @Test
    void disabledCapabilityDoesNotReadTheProviderOrExposeAConfirmation() {
        var current = mock(CurrentAccount.class);
        var account = mock(Account.class);
        when(current.get()).thenReturn(account);
        when(account.getId()).thenReturn(41L);
        when(account.isLinked()).thenReturn(true);
        var controller =
                new LinkedDeletionController(
                        current,
                        LinkedDeletionConfiguration.Runtime.disabled(),
                        mock(at.jausi.security.SessionLogin.class),
                        Clock.systemUTC());
        var response = controller.capability(new MockHttpServletRequest());
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(response.getBody())
                .containsEntry("enabled", false)
                .containsEntry("canConfirm", false)
                .containsEntry("linked", true);
    }
}
