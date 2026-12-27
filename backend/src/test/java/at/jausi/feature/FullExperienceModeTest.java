package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class FullExperienceModeTest {
    private static final long ACTOR = 41L;
    private final MockEnvironment environment =
            new MockEnvironment()
                    .withProperty("jausi.experience.full", "true")
                    .withProperty("jausi.experience.controls.enabled", "false")
                    .withProperty("jausi.features.controls.environment", "PRODUCTION")
                    .withProperty("jausi.profile.enabled", "false");
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final ExperienceFlagStore store = mock(ExperienceFlagStore.class);
    private final FeaturePolicy legacyRollout = new FeaturePolicy(true, Map.of());
    private final ExperienceFlagBoundary boundary =
            new ExperienceFlagBoundary(environment, legacyRollout);
    private final ExperienceFlagService service =
            new ExperienceFlagService(account, roles, boundary, store, environment);

    @BeforeEach
    void sessionAndUntouchedFlags() {
        when(account.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        for (String key : ExperienceFlagBoundary.KEYS) {
            when(store.read(key))
                    .thenReturn(
                            new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 0, null));
        }
    }

    @Test
    void fullModeUsesRegisteredDefaultsOnBothHostingEnvironmentsWithoutLegacyVariables() {
        for (String deployment : new String[] {"STAGING", "PRODUCTION"}) {
            environment.setProperty("jausi.features.controls.environment", deployment);
            assertThat(boundary.adminTargetingEnabled()).isTrue();
            assertThat(service.readAdmin())
                    .hasSize(8)
                    .allSatisfy(setting -> {
                        assertThat(setting.audience())
                                .isEqualTo(
                                        (ExperienceFlagBoundary.SHOPPING.equals(setting.key())
                                                        || ExperienceFlagBoundary.SHOPPING_GUEST
                                                                .equals(setting.key())
                                                        || "household".equals(setting.key()))
                                                ? ExperienceAudience.NONE
                                                : ExperienceAudience.ALL);
                        assertThat(setting.revision()).isZero();
                    });
            assertThat(service.exposure(ACTOR).values()).hasSize(4).containsOnly(true);
            assertThat(service.enabled(ExperienceFlagBoundary.SHOPPING, ACTOR)).isFalse();
            assertThat(
                            new PreferenceWizardPolicy(
                                            account, roles, legacyRollout, environment, service)
                                    .enabled())
                    .isTrue();
        }
    }

    @Test
    void untouchedShoppingBetaIsAvailableOnlyForTheExactHostedStagingIssuer() {
        String issuer = "spring.security.oauth2.client.provider.keycloak.issuer-uri";
        String key = ExperienceFlagBoundary.SHOPPING;
        environment.setProperty("jausi.features.controls.environment", "STAGING");
        for (String endpoint :
                new String[] {
                    "https://auth.jausi.at/realms/jausi",
                    "https://auth-staging.jausi.at.evil.invalid/realms/jausi",
                    "https://auth-staging.jausi.at/realms/jausi/",
                    ""
                }) {
            environment.setProperty(issuer, endpoint);
            assertThat(service.enabled(key, ACTOR)).isFalse();
            assertThat(service.exposure(ACTOR)).doesNotContainKey(key);
        }
        // The exact issuer and full product mode identify hosted staging.
        environment.setProperty(issuer, "https://auth-staging.jausi.at/realms/jausi");
        assertThat(service.enabled(key, ACTOR)).isTrue();
        assertThat(service.exposure(ACTOR)).containsEntry(key, true);
        assertThat(service.readAdmin())
                .anySatisfy(setting -> {
                    assertThat(setting.key()).isEqualTo(key);
                    assertThat(setting.audience()).isEqualTo(ExperienceAudience.ALL);
                    assertThat(setting.revision()).isZero();
                });

        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 1, null));
        assertThat(service.enabled(key, ACTOR)).isFalse();
        assertThat(service.exposure(ACTOR)).doesNotContainKey(key);

        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.BETA, 2, null));
        when(store.betaMember(key, ACTOR, 2)).thenReturn(true, false);
        assertThat(service.enabled(key, ACTOR)).isTrue();
        assertThat(service.enabled(key, ACTOR)).isFalse();

        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 0, null));
        environment.setProperty("jausi.experience.full", "false");
        assertThat(service.enabled(key, ACTOR)).isFalse();
    }

    @Test
    void householdStartsDisabledInProductionAndEnabledOnlyInHostedStaging() {
        String household = "household";
        assertThat(service.enabled(household, ACTOR)).isFalse();
        assertThat(service.exposure(ACTOR)).doesNotContainKey(household);

        environment.setProperty("jausi.features.controls.environment", "STAGING");
        environment.setProperty(
                "spring.security.oauth2.client.provider.keycloak.issuer-uri",
                "https://auth-staging.jausi.at/realms/jausi");
        assertThat(service.enabled(household, ACTOR)).isTrue();
        assertThat(service.exposure(ACTOR)).containsEntry(household, true);
        when(store.read(household))
                .thenReturn(
                        new ExperienceFlagStore.Setting(
                                household, ExperienceAudience.NONE, 1, null));
        assertThat(service.enabled(household, ACTOR)).isFalse();
        assertThat(service.exposure(ACTOR)).doesNotContainEntry(household, true);
    }

    @Test
    void delegatedOwnerRequiresBothFlagsAndNeverGrantsAnAnonymousAccountSession() {
        environment.setProperty(
                "spring.security.oauth2.client.provider.keycloak.issuer-uri",
                "https://auth-staging.jausi.at/realms/jausi");
        when(account.id()).thenReturn(0L);
        when(roles.roles()).thenReturn(Set.of());
        assertThat(service.delegatedShoppingAllowed(ACTOR)).isTrue();
        assertThat(service.enabled(ExperienceFlagBoundary.SHOPPING, ACTOR)).isFalse();
        assertThat(service.delegatedShoppingAllowed(0)).isFalse();

        String guest = ExperienceFlagBoundary.SHOPPING_GUEST;
        when(store.read(guest))
                .thenReturn(
                        new ExperienceFlagStore.Setting(guest, ExperienceAudience.BETA, 1, null));
        when(store.betaMember(guest, ACTOR, 1)).thenReturn(true, false);
        assertThat(service.delegatedShoppingAllowed(ACTOR)).isTrue();
        assertThat(service.delegatedShoppingAllowed(ACTOR)).isFalse();

        when(store.read(guest))
                .thenReturn(
                        new ExperienceFlagStore.Setting(guest, ExperienceAudience.ALL, 2, null));
        String shopping = ExperienceFlagBoundary.SHOPPING;
        when(store.read(shopping))
                .thenReturn(
                        new ExperienceFlagStore.Setting(
                                shopping, ExperienceAudience.NONE, 1, null));
        assertThat(service.delegatedShoppingAllowed(ACTOR)).isFalse();
    }

    @Test
    void explicitOffAndTargetedDecisionsSurviveTheFullDefault() {
        String key = "starter-catalog";
        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.NONE, 1, null));
        assertThat(service.exposure(ACTOR)).containsEntry(key, false);
        assertThat(service.readAdmin())
                .anySatisfy(setting -> {
                    assertThat(setting.key()).isEqualTo(key);
                    assertThat(setting.audience()).isEqualTo(ExperienceAudience.NONE);
                    assertThat(setting.revision()).isEqualTo(1);
                });
        when(store.read(key))
                .thenReturn(new ExperienceFlagStore.Setting(key, ExperienceAudience.BETA, 2, null));
        when(store.betaMember(key, ACTOR, 2)).thenReturn(true, false);
        assertThat(service.enabled(key, ACTOR)).isTrue();
        assertThat(service.enabled(key, ACTOR)).isFalse();
    }

    @Test
    void ordinaryAccountCannotManageFlagsOrUseAnotherAccount() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertThat(service.exposure(ACTOR).values()).hasSize(4).containsOnly(true);
        assertThatThrownBy(service::readAdmin).isInstanceOf(ApiException.class);
        assertThatThrownBy(service::readBeta).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.change("starter-catalog", ExperienceAudience.ALL, 0))
                .isInstanceOf(ApiException.class);
        assertThat(service.enabled("starter-catalog", ACTOR + 1)).isFalse();
        assertThat(service.enabled("admin-console", ACTOR)).isFalse();
    }
}
