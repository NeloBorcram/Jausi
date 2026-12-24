package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.web.ApiException;
import org.junit.jupiter.api.Test;

class AccountPreferencesDisabledTest {
    @Test
    void disabledFeatureNeverAccessesPreferenceStorage() {
        CurrentAccount current = mock(CurrentAccount.class);
        AccountPreferencesService service = mock(AccountPreferencesService.class);
        when(current.id()).thenReturn(1L);
        AccountPreferencesController controller =
                new AccountPreferencesController(current, service, false);
        assertThat(controller.read().getBody())
                .isEqualTo(AccountPreferencesController.Preferences.empty(false));
        assertThatThrownBy(() -> controller.replace(null)).isInstanceOf(ApiException.class);
        verifyNoInteractions(service);
    }
}
