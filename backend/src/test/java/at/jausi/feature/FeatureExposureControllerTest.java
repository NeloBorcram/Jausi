package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

class FeatureExposureControllerTest {
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);

    @BeforeEach
    void session() {
        when(account.id()).thenReturn(1L);
    }

    @Test
    void developerExposureIsReadOnlyAndReevaluatedFromCurrentEffectiveRoles() {
        var controller = controller(explicitDeveloperRollout());
        when(roles.roles())
                .thenReturn(Set.of(AppRole.USER, AppRole.DEV), Set.of(AppRole.USER));
        var result = controller.features();
        assertThat(result.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(result.getBody()).isEqualTo(new FeatureExposureController.Features(true));
        assertThat(controller.features().getBody())
                .isEqualTo(new FeatureExposureController.Features(false));
    }

    @Test
    void defaultProductionAndKillSwitchConfigurationNeverExposePreview() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.DEV));
        var productionDefaults = new MockEnvironment();
        productionDefaults.setActiveProfiles("prod");
        for (var configuration :
                new MockEnvironment[] {
                    new MockEnvironment(),
                    productionDefaults,
                    explicitDeveloperRollout().withProperty("jausi.features.kill-switch", "true"),
                    explicitDeveloperRollout().withProperty("jausi.features.rules", "invalid")
                }) {
            assertThat(controller(configuration).features().getBody())
                    .isEqualTo(new FeatureExposureController.Features(false));
        }
    }

    @Test
    void roleSourceFailureIsNotExposure() {
        when(roles.roles()).thenThrow(new IllegalStateException("Unavailable"));
        assertThat(controller(explicitDeveloperRollout()).features().getBody())
                .isEqualTo(new FeatureExposureController.Features(false));
    }

    @Test
    void noSessionCannotEvaluateAnyRoles() {
        when(account.id())
                .thenThrow(new AuthenticationCredentialsNotFoundException("No session"));
        assertThatThrownBy(() -> controller(explicitDeveloperRollout()).features())
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
        verifyNoInteractions(roles);
    }

    @Test
    void changedAccountBindingDoesNotReturnAnExposureHint() {
        when(account.id()).thenReturn(1L, 1L, 1L, 2L);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.DEV));
        assertThatThrownBy(() -> controller(explicitDeveloperRollout()).features())
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
    }

    private MockEnvironment explicitDeveloperRollout() {
        return new MockEnvironment()
                .withProperty("jausi.features.kill-switch", "false")
                .withProperty("jausi.features.rules", "developer-preview=DEV");
    }

    private FeatureExposureController controller(MockEnvironment configuration) {
        var policy = new FeatureRolloutConfiguration().featurePolicy(configuration);
        return new FeatureExposureController(
                account, new CurrentFeatureRollout(account, roles, policy));
    }
}
