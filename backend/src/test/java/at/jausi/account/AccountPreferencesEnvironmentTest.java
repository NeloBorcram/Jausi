package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

class AccountPreferencesEnvironmentTest {
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final AccountPreferencesService service = mock(AccountPreferencesService.class);

    @Test
    void springEnvironmentWithoutFlagRetainsDisabledDefault() {
        assertDisabled(Map.of());
    }

    @Test
    void explicitFalseDisablesPreferencesWithoutReadingData() {
        assertDisabled(Map.of("JAUSI_PROFILE_ENABLED", "false"));
    }

    @Test
    void composeEnvironmentTrueEnablesPreferences() {
        when(current.id()).thenReturn(1L);
        when(service.read(1L)).thenReturn(AccountPreferencesController.Preferences.empty(true));
        try (var context = context(Map.of("JAUSI_PROFILE_ENABLED", "true"))) {
            assertThat(context.getBean(AccountPreferencesController.class).read().getBody())
                    .isEqualTo(AccountPreferencesController.Preferences.empty(true));
        }
        verify(service).read(1L);
    }

    private void assertDisabled(Map<String, Object> values) {
        when(current.id()).thenReturn(1L);
        try (var context = context(values)) {
            assertThat(context.getBean(AccountPreferencesController.class).read().getBody())
                    .isEqualTo(AccountPreferencesController.Preferences.empty(false));
        }
        verifyNoInteractions(service);
    }

    private AnnotationConfigApplicationContext context(Map<String, Object> values) {
        var context = new AnnotationConfigApplicationContext();
        var sources = context.getEnvironment().getPropertySources();
        sources.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
        sources.replace(
                StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                new SystemEnvironmentPropertySource(
                        StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME, values));
        context.registerBean(CurrentAccount.class, () -> current);
        context.registerBean(AccountPreferencesService.class, () -> service);
        context.register(AccountPreferencesController.class);
        context.refresh();
        return context;
    }
}
