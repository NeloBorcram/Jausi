package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

class CurrentFeatureRolloutTest {
    private static final String FEATURE = "developer-preview";
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private static final Set<AppRole> DEV = Set.of(AppRole.USER, AppRole.DEV);
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);

    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);

    @BeforeEach
    void currentSession() {
        when(account.id()).thenReturn(1L);
    }

    @Test
    void onlyCurrentEffectiveDeveloperRoleCanOpenDeveloperPreview() {
        var rollout = rollout(false, FeaturePolicy.Mode.DEV, Set.of());
        when(roles.roles()).thenReturn(DEV, OWNER, USER);
        assertThat(rollout.enabled(FEATURE)).isTrue();
        assertThat(rollout.enabled(FEATURE)).isFalse();
        assertThat(rollout.enabled(FEATURE)).isFalse();
    }

    @Test
    void usesCurrentAccountForCohortAndDoesNotCachePriorDecision() {
        var rollout = rollout(false, FeaturePolicy.Mode.COHORT, Set.of(1L));
        when(roles.roles()).thenReturn(USER);
        when(account.id()).thenReturn(1L, 1L, 2L, 2L);
        assertThat(rollout.enabled(FEATURE)).isTrue();
        assertThat(rollout.enabled(FEATURE)).isFalse();
    }

    @Test
    void rejectsChangingAccountBindingWhileEvaluatingEffectiveRoles() {
        var rollout = rollout(false, FeaturePolicy.Mode.ALL, Set.of());
        when(roles.roles()).thenReturn(DEV);
        when(account.id()).thenReturn(1L, 2L);
        assertThat(rollout.enabled(FEATURE)).isFalse();
    }

    @Test
    void missingOrInvalidAccountCanNeverEnableAFlag() {
        var rollout = rollout(false, FeaturePolicy.Mode.ALL, Set.of());
        when(account.id())
                .thenThrow(new AuthenticationCredentialsNotFoundException("No session"))
                .thenReturn(0L);
        assertThat(rollout.enabled(FEATURE)).isFalse();
        assertThat(rollout.enabled(FEATURE)).isFalse();
        verifyNoInteractions(roles);
    }

    @Test
    void unavailableEffectiveRolesCannotEnableFlagsEvenForAll() {
        var rollout = rollout(false, FeaturePolicy.Mode.ALL, Set.of());
        when(roles.roles()).thenThrow(new IllegalStateException("Unavailable")).thenReturn(null);
        assertThat(rollout.enabled(FEATURE)).isFalse();
        assertThat(rollout.enabled(FEATURE)).isFalse();
    }

    @Test
    void evenADeveloperCannotOverrideKillSwitchOffOrUnknownFeature() {
        when(roles.roles()).thenReturn(DEV);
        assertThat(rollout(true, FeaturePolicy.Mode.DEV, Set.of()).enabled(FEATURE)).isFalse();
        assertThat(rollout(false, FeaturePolicy.Mode.OFF, Set.of()).enabled(FEATURE)).isFalse();
        assertThat(rollout(false, FeaturePolicy.Mode.ALL, Set.of()).enabled("admin-console"))
                .isFalse();
    }

    private CurrentFeatureRollout rollout(
            boolean killSwitch, FeaturePolicy.Mode mode, Set<Long> cohort) {
        return new CurrentFeatureRollout(
                account,
                roles,
                new FeaturePolicy(
                        killSwitch, Map.of(FEATURE, new FeaturePolicy.Rule(mode, cohort))));
    }
}
