package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class FeaturePreferencesServiceTest {
    private static final String FEATURE = "developer-preview";
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final FeaturePreferenceStore store = mock(FeaturePreferenceStore.class);

    @BeforeEach
    void session() {
        when(account.id()).thenReturn(41L);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        when(store.read(41L)).thenReturn(Map.of());
    }

    @Test
    void approvedProductionKeepsOrdinaryAccountsBasicAndLimitsPreviewToEligibleRoles() {
        var config =
                staging()
                        .withProperty("jausi.features.controls.environment", "PRODUCTION")
                        .withProperty("jausi.features.controls.protected-staging", "false")
                        .withProperty("jausi.features.controls.production-approved", "true");
        var service = service(config, false, FeaturePolicy.Mode.ALL);
        assertThat(service.read().features()).isEmpty();
        verifyNoInteractions(store);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        assertThat(service.read().tier()).isEqualTo("FULL");
        assertThat(service.read().features()).hasSize(1);
        config.setProperty("jausi.features.controls.production-approved", "false");
        assertThat(service.read().features()).isEmpty();
    }

    @Test
    void disabledProductionUnknownAndUnprotectedBoundariesNeverExposeOrStorePreferences() {
        for (var configuration :
                new MockEnvironment[] {
                    new MockEnvironment(),
                    staging().withProperty("jausi.features.controls.enabled", "false"),
                    staging().withProperty("jausi.features.controls.enabled", "TRUE"),
                    staging()
                            .withProperty("jausi.features.controls.environment", "PRODUCTION")
                            .withProperty("jausi.features.controls.protected-staging", "false"),
                    staging()
                            .withProperty(
                                    "jausi.features.controls.environment",
                                    "https://staging.jausi.at"),
                    staging().withProperty("jausi.features.controls.protected-staging", "false"),
                    staging().withProperty("jausi.features.controls.protected-staging", "TRUE")
                }) {
            var service = service(configuration, false, FeaturePolicy.Mode.ALL);
            assertThat(service.read().tier()).isNull();
            assertThat(service.read().features()).isEmpty();
            assertThatThrownBy(() -> service.change(FEATURE, true))
                    .isInstanceOf(RuntimeException.class);
        }
        verifyNoInteractions(store);
    }

    @Test
    void killSwitchAndEachMissingApprovalHideEverythingEvenForAnOwner() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var killed = service(staging(), true, FeaturePolicy.Mode.ALL);
        assertThat(killed.read().features()).isEmpty();
        assertThat(killed.enabled(FEATURE)).isFalse();
        for (String gate :
                new String[] {"exposure-approved", "security-approved", "privacy-approved"}) {
            var blocked =
                    service(
                            staging()
                                    .withProperty(
                                            "jausi.features.controls.developer-preview." + gate,
                                            "false"),
                            false,
                            FeaturePolicy.Mode.ALL);
            assertThat(blocked.read().features()).isEmpty();
            assertThat(blocked.enabled(FEATURE)).isFalse();
            assertThatThrownBy(() -> blocked.change(FEATURE, true))
                    .isInstanceOf(RuntimeException.class);
        }
        verifyNoInteractions(store);
    }

    @Test
    void protectedStagingExposesOnlyApprovedRegisteredFeatureAndUsesTheCurrentAccount() {
        var service = service(staging(), false, FeaturePolicy.Mode.ALL);
        var snapshot = service.read();
        assertThat(snapshot.tier()).isEqualTo("FULL");
        assertThat(snapshot.features()).hasSize(1);
        assertThat(snapshot.features().get(0).key()).isEqualTo(FEATURE);
        assertThat(snapshot.features().get(0).visibility()).isEqualTo("VISIBLE_TOGGLEABLE");
        assertThat(snapshot.features().get(0).enabled()).isTrue();
        verify(store).read(41L);
    }

    @Test
    void personalOptOutNarrowsTheExistingRolloutAndCannotCreateANewFeature() {
        when(store.read(41L)).thenReturn(Map.of(FEATURE, false));
        var service = service(staging(), false, FeaturePolicy.Mode.ALL);
        assertThat(service.enabled(FEATURE)).isFalse();
        assertThat(service.read().features().get(0).enabled()).isFalse();
        assertThat(service.enabled("inventory-detailed")).isFalse();
        assertThat(service.enabled("admin-console")).isFalse();
        assertThatThrownBy(() -> service.change("inventory-detailed", true))
                .isInstanceOf(RuntimeException.class);
    }

    @Test
    void savesOnlyTheCurrentAccountsExplicitChoiceAndReturnsAuthoritativeState() {
        when(store.read(41L)).thenReturn(Map.of(), Map.of(FEATURE, false));
        var service = service(staging(), false, FeaturePolicy.Mode.ALL);
        var result = service.change(FEATURE, false);
        verify(store).write(41L, FEATURE, false);
        assertThat(result.features().get(0).enabled()).isFalse();
    }

    @Test
    void currentEffectiveRolesAreReevaluatedSoNormalViewCannotKeepADeveloperRollout() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.DEV));
        var service = service(staging(), false, FeaturePolicy.Mode.DEV);
        assertThat(service.enabled(FEATURE)).isTrue();
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertThat(service.enabled(FEATURE)).isFalse();
        assertThatThrownBy(() -> service.change(FEATURE, true))
                .isInstanceOf(RuntimeException.class);
    }

    @Test
    void lockedAndHiddenControlsCannotBeOverriddenByAnyPersonalChoice() {
        var locked =
                service(
                        staging()
                                .withProperty(
                                        "jausi.features.controls.developer-preview.visibility",
                                        "VISIBLE_LOCKED"),
                        false,
                        FeaturePolicy.Mode.ALL);
        assertThatThrownBy(() -> locked.change(FEATURE, false))
                .isInstanceOf(RuntimeException.class);
        var hidden =
                service(
                        staging()
                                .withProperty(
                                        "jausi.features.controls.developer-preview.visibility",
                                        "HIDDEN"),
                        false,
                        FeaturePolicy.Mode.ALL);
        assertThat(hidden.read().features()).isEmpty();
        assertThatThrownBy(() -> hidden.change(FEATURE, true)).isInstanceOf(RuntimeException.class);
        verifyNoInteractions(store);
    }

    @Test
    void sessionBindingMustStillMatchAfterRolesWereReadBeforeTouchingStorage() {
        when(account.id()).thenReturn(41L, 99L);
        var service = service(staging(), false, FeaturePolicy.Mode.ALL);
        assertThatThrownBy(service::read).isInstanceOf(RuntimeException.class);
        verifyNoInteractions(store);
    }

    @Test
    void unavailableStorageCannotEnableAFeatureOrExposeProviderDetails() {
        when(store.read(41L)).thenThrow(new IllegalStateException("private-provider-detail"));
        var service = service(staging(), false, FeaturePolicy.Mode.ALL);
        assertThat(service.enabled(FEATURE)).isFalse();
        assertThatThrownBy(service::read)
                .isInstanceOf(RuntimeException.class)
                .hasMessageNotContaining("private-provider-detail");
    }

    private FeaturePreferencesService service(
            MockEnvironment configuration, boolean killed, FeaturePolicy.Mode mode) {
        return new FeaturePreferencesService(
                account,
                roles,
                new FeaturePolicy(killed, Map.of(FEATURE, new FeaturePolicy.Rule(mode, Set.of()))),
                store,
                configuration);
    }

    private static MockEnvironment staging() {
        return new MockEnvironment()
                .withProperty("jausi.features.controls.enabled", "true")
                .withProperty("jausi.features.controls.environment", "STAGING")
                .withProperty("jausi.features.controls.protected-staging", "true")
                .withProperty(
                        "jausi.features.controls.developer-preview.visibility",
                        "VISIBLE_TOGGLEABLE")
                .withProperty("jausi.features.controls.developer-preview.exposure-approved", "true")
                .withProperty("jausi.features.controls.developer-preview.security-approved", "true")
                .withProperty("jausi.features.controls.developer-preview.privacy-approved", "true");
    }
}
