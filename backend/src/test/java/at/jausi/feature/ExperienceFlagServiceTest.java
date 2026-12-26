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
import at.jausi.web.ApiException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

/** Runtime feature controls cannot grant their own approval or cross account boundaries. */
class ExperienceFlagServiceTest {
    private static final String FEATURE = "preference-wizard";
    private static final String CONSOLE = "jausi.admin.console.enabled";
    private static final long ACTOR = 41L;
    private static final Instant ACTIVATED = Instant.parse("2026-12-24T12:00:00Z");
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final ExperienceFlagStore store = mock(ExperienceFlagStore.class);

    @BeforeEach
    void session() {
        when(account.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
    }

    @Test
    void ordinaryDeveloperAndModeratorCannotReadOrChangeControls() {
        var service = service(approved(), false);
        for (AppRole role : new AppRole[] {AppRole.USER, AppRole.DEV, AppRole.MODERATOR}) {
            when(roles.roles()).thenReturn(Set.of(role));
            assertThatThrownBy(service::readAdmin).isInstanceOf(RuntimeException.class);
            assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 0L))
                    .isInstanceOf(RuntimeException.class);
        }
        verifyNoInteractions(store);
    }

    @Test
    void consoleRequiresExactTrueBeforeReadingOrWriting() {
        for (String value : new String[] {"false", "TRUE", " true", "true ", "1", ""}) {
            var service = service(approved().withProperty(CONSOLE, value), false);
            assertThatThrownBy(service::readAdmin).isInstanceOf(RuntimeException.class);
            assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 0L))
                    .isInstanceOf(RuntimeException.class);
        }
        verifyNoInteractions(store);
    }

    @Test
    void invalidOrChangingAccountCannotReadOrWrite() {
        var service = service(approved(), false);
        when(account.id()).thenReturn(0L);
        assertThatThrownBy(service::readAdmin).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 0L))
                .isInstanceOf(RuntimeException.class);
        when(account.id()).thenReturn(ACTOR, ACTOR + 1);
        assertThatThrownBy(service::readAdmin).isInstanceOf(RuntimeException.class);
        when(account.id()).thenReturn(ACTOR, ACTOR + 1);
        assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 0L))
                .isInstanceOf(RuntimeException.class);
        when(account.id()).thenThrow(new AuthenticationCredentialsNotFoundException("No session"));
        assertThatThrownBy(service::readAdmin).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 0L))
                .isInstanceOf(RuntimeException.class);
        verifyNoInteractions(store);
    }

    @Test
    void adminAndOwnerReadOnlyApprovedRegisteredControls() {
        var setting = setting(ExperienceAudience.NONE);
        when(store.read(FEATURE)).thenReturn(setting);
        var service = service(approved(), false);
        for (AppRole role : new AppRole[] {AppRole.ADMIN, AppRole.OWNER}) {
            when(roles.roles()).thenReturn(Set.of(AppRole.USER, role));
            assertThat(service.readAdmin()).containsExactly(setting);
        }
    }

    @Test
    void deniedBoundaryAndUnknownKeysNeverReachStore() {
        var killed = service(approved(), true);
        assertThat(killed.readAdmin()).isEmpty();
        assertThat(killed.enabled(FEATURE, ACTOR)).isFalse();
        assertThatThrownBy(() -> killed.change(FEATURE, ExperienceAudience.ALL, 0L))
                .isInstanceOf(RuntimeException.class);
        var service = service(approved(), false);
        for (String unknown : new String[] {null, "", "admin-console", "preference-wizard "}) {
            assertThat(service.enabled(unknown, ACTOR)).isFalse();
            assertThatThrownBy(() -> service.change(unknown, ExperienceAudience.ALL, 0L))
                    .isInstanceOf(RuntimeException.class);
        }
        verifyNoInteractions(store);
    }

    @Test
    void changeUsesCurrentAdminActorAndExpectedRevisionAndReturnsStoredSetting() {
        var stored =
                new ExperienceFlagStore.Setting(FEATURE, ExperienceAudience.NEW, 8L, ACTIVATED);
        when(store.change(FEATURE, ExperienceAudience.NEW, 7L, ACTOR)).thenReturn(stored);
        when(store.read(FEATURE)).thenReturn(stored);
        var service = service(approved(), false);
        assertThat(service.change(FEATURE, ExperienceAudience.NEW, 7L)).isEqualTo(stored);
        verify(store).change(FEATURE, ExperienceAudience.NEW, 7L, ACTOR);
    }

    @Test
    void staleRevisionSurfacesConflictInsteadOfRetryingUpdate() {
        when(store.read(FEATURE)).thenReturn(setting(ExperienceAudience.NONE));
        when(store.change(FEATURE, ExperienceAudience.ALL, 6L, ACTOR))
                .thenThrow(ApiException.conflict("Stale revision"));
        var service = service(approved(), false);
        assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 6L))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        failure -> {
                            assertThat(failure.toResponse().getStatusCode())
                                    .isEqualTo(HttpStatus.CONFLICT);
                        });
        verify(store).change(FEATURE, ExperienceAudience.ALL, 6L, ACTOR);
    }

    @Test
    void missingApprovalCannotBeOverriddenByChange() {
        var config = approved().withProperty("jausi.profile.enabled", "false");
        var service = service(config, false);
        assertThat(service.readAdmin()).isEmpty();
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
        assertThatThrownBy(() -> service.change(FEATURE, ExperienceAudience.ALL, 0L))
                .isInstanceOf(RuntimeException.class);
        verifyNoInteractions(store);
    }

    @Test
    void ordinaryCurrentAccountCanUseNewAudienceOnlyAfterActivation() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        when(store.read(FEATURE)).thenReturn(setting(ExperienceAudience.NEW));
        var service = service(approved(), false);
        when(store.createdAt(ACTOR)).thenReturn(ACTIVATED.minusSeconds(1));
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
        when(store.createdAt(ACTOR)).thenReturn(ACTIVATED);
        assertThat(service.enabled(FEATURE, ACTOR)).isTrue();
        when(store.createdAt(ACTOR)).thenReturn(ACTIVATED.plusSeconds(1));
        assertThat(service.enabled(FEATURE, ACTOR)).isTrue();
        when(store.createdAt(ACTOR)).thenReturn(null);
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
    }

    @Test
    void allAndNoneHonorCurrentStoredAudienceIncludingLegacyAccounts() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        when(store.createdAt(ACTOR)).thenReturn(null);
        var service = service(approved(), false);
        when(store.read(FEATURE)).thenReturn(setting(ExperienceAudience.ALL));
        assertThat(service.enabled(FEATURE, ACTOR)).isTrue();
        when(store.read(FEATURE)).thenReturn(setting(ExperienceAudience.NONE));
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
    }

    @Test
    void invalidMissingOrDifferentSessionCannotUseFeature() {
        var service = service(approved(), false);
        assertThat(service.enabled(FEATURE, 0L)).isFalse();
        assertThat(service.enabled(FEATURE, ACTOR + 1)).isFalse();
        when(account.id()).thenThrow(new AuthenticationCredentialsNotFoundException("No session"));
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
        verifyNoInteractions(store);
    }

    @Test
    void missingOrUnavailableStoreFailsClosed() {
        var service = service(approved(), false);
        when(store.read(FEATURE)).thenReturn(null);
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
        when(store.read(FEATURE)).thenReturn(setting(ExperienceAudience.NEW));
        when(store.createdAt(ACTOR)).thenThrow(new IllegalStateException("Unavailable"));
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
        when(store.read(FEATURE)).thenThrow(new IllegalStateException("Unavailable"));
        assertThat(service.enabled(FEATURE, ACTOR)).isFalse();
    }

    private static ExperienceFlagStore.Setting setting(ExperienceAudience audience) {
        return new ExperienceFlagStore.Setting(FEATURE, audience, 7L, ACTIVATED);
    }

    private ExperienceFlagService service(MockEnvironment configuration, boolean killed) {
        var boundary =
                new ExperienceFlagBoundary(configuration, new FeaturePolicy(killed, Map.of()));
        return new ExperienceFlagService(account, roles, boundary, store, configuration);
    }

    private static MockEnvironment approved() {
        return new MockEnvironment()
                .withProperty(CONSOLE, "true")
                .withProperty("jausi.experience.controls.enabled", "true")
                .withProperty("jausi.features.controls.environment", "STAGING")
                .withProperty("jausi.features.controls.protected-staging", "true")
                .withProperty("jausi.features.controls.preference-wizard.exposure-approved", "true")
                .withProperty("jausi.features.controls.preference-wizard.security-approved", "true")
                .withProperty("jausi.features.controls.preference-wizard.privacy-approved", "true")
                .withProperty("jausi.profile.enabled", "true");
    }
}
