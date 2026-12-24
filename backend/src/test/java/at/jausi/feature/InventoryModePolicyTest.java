package at.jausi.feature;

import static at.jausi.feature.FeatureAvailabilityPolicy.Tier.BASIC;
import static at.jausi.feature.FeatureAvailabilityPolicy.Tier.BETA;
import static at.jausi.feature.FeatureAvailabilityPolicy.Tier.FULL;
import static at.jausi.feature.FeatureAvailabilityPolicy.Visibility.VISIBLE_LOCKED;
import static at.jausi.feature.FeatureAvailabilityPolicy.Visibility.VISIBLE_TOGGLEABLE;
import static at.jausi.feature.InventoryModePolicy.DetailedControl.HIDDEN;
import static at.jausi.feature.InventoryModePolicy.DetailedControl.LOCKED_OFF;
import static at.jausi.feature.InventoryModePolicy.DetailedControl.LOCKED_ON;
import static at.jausi.feature.InventoryModePolicy.DetailedControl.TOGGLEABLE;
import static at.jausi.feature.InventoryModePolicy.Mode.DETAILED;
import static at.jausi.feature.InventoryModePolicy.Mode.QUICK;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.account.AppRole;
import at.jausi.feature.FeatureAvailabilityPolicy.Deployment;
import at.jausi.feature.FeatureAvailabilityPolicy.Hint;
import at.jausi.feature.FeatureAvailabilityPolicy.Preconditions;
import at.jausi.feature.FeatureAvailabilityPolicy.SessionAccess;
import at.jausi.feature.FeatureAvailabilityPolicy.Tier;
import at.jausi.feature.InventoryModePolicy.DetailedControl;
import at.jausi.feature.InventoryModePolicy.Mode;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class InventoryModePolicyTest {
    private static final Deployment STAGING = Deployment.parse("STAGING", "true", "false");
    private static final Preconditions ALLOWED = new Preconditions(true, true, true);
    private static final SessionAccess FULL_USER = session(FULL, true);

    @Test
    void detailedRequiresSeparateScopeApprovalEvenWithFullStagingAccess() {
        for (DetailedControl control : DetailedControl.values()) {
            var policy = new InventoryModePolicy(STAGING, control, false);
            var result = policy.resolve(FULL_USER, ALLOWED, DETAILED);
            assertThat(result.mode()).isEqualTo(QUICK);
            assertThat(result.detailedHint()).isEmpty();
        }
    }

    @Test
    void quickRemainsDefaultAndSelectableForEveryEligiblePresentation() {
        for (DetailedControl control : DetailedControl.values()) {
            var policy = new InventoryModePolicy(STAGING, control, true);
            assertThat(policy.resolve(FULL_USER, ALLOWED, null).mode()).isEqualTo(QUICK);
            assertThat(policy.resolve(FULL_USER, ALLOWED, QUICK).mode()).isEqualTo(QUICK);
        }
    }

    @Test
    void basicAndBetaNeverGainDetailedAccessEvenWithSavedDetailedPreference() {
        for (Tier tier : List.of(BASIC, BETA)) {
            for (DetailedControl control : DetailedControl.values()) {
                var policy = new InventoryModePolicy(STAGING, control, true);
                var result = policy.resolve(session(tier, true), ALLOWED, DETAILED);
                assertThat(result.mode()).isEqualTo(QUICK);
                assertThat(result.detailedHint()).isEmpty();
            }
        }
        var policy = new InventoryModePolicy(STAGING, TOGGLEABLE, true);
        assertThat(policy.resolve(session(null, true), ALLOWED, DETAILED).mode())
                .isEqualTo(DETAILED);
    }

    @Test
    void adminServerPresentationAndPersonalViewSelectionAreIndependent() {
        var hidden = new InventoryModePolicy(STAGING, HIDDEN, true);
        var unspecified = new InventoryModePolicy(STAGING, null, true);
        assertThat(hidden.resolve(FULL_USER, ALLOWED, DETAILED).detailedHint()).isEmpty();
        assertThat(unspecified.resolve(FULL_USER, ALLOWED, DETAILED).detailedHint()).isEmpty();

        var off = new InventoryModePolicy(STAGING, LOCKED_OFF, true);
        var denied = off.resolve(FULL_USER, ALLOWED, DETAILED);
        assertThat(denied.mode()).isEqualTo(QUICK);
        assertThat(denied.detailedHint()).contains(new Hint(VISIBLE_LOCKED, false));

        var on = new InventoryModePolicy(STAGING, LOCKED_ON, true);
        var quick = on.resolve(FULL_USER, ALLOWED, QUICK);
        assertThat(quick.mode()).isEqualTo(QUICK);
        assertThat(quick.detailedHint()).contains(new Hint(VISIBLE_LOCKED, true));
        assertThat(on.resolve(FULL_USER, ALLOWED, DETAILED).mode()).isEqualTo(DETAILED);

        var toggle = new InventoryModePolicy(STAGING, TOGGLEABLE, true);
        var preferredQuick = toggle.resolve(FULL_USER, ALLOWED, QUICK);
        assertThat(preferredQuick.mode()).isEqualTo(QUICK);
        assertThat(preferredQuick.detailedHint()).contains(new Hint(VISIBLE_TOGGLEABLE, false));
        var preferredDetailed = toggle.resolve(FULL_USER, ALLOWED, DETAILED);
        assertThat(preferredDetailed.mode()).isEqualTo(DETAILED);
        assertThat(preferredDetailed.detailedHint()).contains(new Hint(VISIBLE_TOGGLEABLE, true));
    }

    @Test
    void staleDetailedPreferenceFallsBackAfterAnyExposureOrSecurityChange() {
        var policy = new InventoryModePolicy(STAGING, TOGGLEABLE, true);
        assertThat(policy.resolve(FULL_USER, ALLOWED, DETAILED).mode()).isEqualTo(DETAILED);
        for (Preconditions changed :
                Arrays.asList(
                        null,
                        new Preconditions(false, true, true),
                        new Preconditions(true, false, true),
                        new Preconditions(true, true, false))) {
            var result = policy.resolve(FULL_USER, changed, DETAILED);
            assertThat(result.mode()).isEqualTo(QUICK);
            assertThat(result.detailedHint()).isEmpty();
        }
        assertThat(policy.resolve(session(BASIC, true), ALLOWED, DETAILED).mode()).isEqualTo(QUICK);
        assertThat(policy.resolve(session(FULL, false), ALLOWED, DETAILED).mode()).isEqualTo(QUICK);
        assertThat(policy.resolve(null, ALLOWED, DETAILED).mode()).isEqualTo(QUICK);
        // Fallback does not alter the stored preference; re-eligibility is a fresh evaluation.
        assertThat(policy.resolve(FULL_USER, ALLOWED, DETAILED).mode()).isEqualTo(DETAILED);
    }

    @Test
    void productionUnknownEnvironmentAndPreviewKillNeverHideQuickOrExposeDetailed() {
        var elevated = new SessionAccess(1, Set.of(AppRole.USER, AppRole.OWNER), FULL, true);
        for (Deployment deployment :
                List.of(
                        Deployment.parse("PRODUCTION", "false", "false"),
                        Deployment.parse("STAGING", "false", "false"),
                        Deployment.parse("UNKNOWN", "true", "false"),
                        Deployment.parse("STAGING", "true", "true"))) {
            var policy = new InventoryModePolicy(deployment, LOCKED_ON, true);
            for (Mode preferred : Mode.values()) {
                var result = policy.resolve(elevated, ALLOWED, preferred);
                assertThat(result.mode()).isEqualTo(QUICK);
                assertThat(result.detailedHint()).isEmpty();
            }
        }
    }

    private static SessionAccess session(Tier tier, boolean boundary) {
        return new SessionAccess(1, Set.of(AppRole.USER), tier, boundary);
    }
}
