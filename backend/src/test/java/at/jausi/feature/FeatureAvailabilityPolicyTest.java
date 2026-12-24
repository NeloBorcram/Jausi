package at.jausi.feature;

import static at.jausi.feature.FeatureAvailabilityPolicy.Environment.PRODUCTION;
import static at.jausi.feature.FeatureAvailabilityPolicy.Environment.STAGING;
import static at.jausi.feature.FeatureAvailabilityPolicy.Tier.BASIC;
import static at.jausi.feature.FeatureAvailabilityPolicy.Tier.BETA;
import static at.jausi.feature.FeatureAvailabilityPolicy.Tier.FULL;
import static at.jausi.feature.FeatureAvailabilityPolicy.Visibility.HIDDEN;
import static at.jausi.feature.FeatureAvailabilityPolicy.Visibility.VISIBLE_LOCKED;
import static at.jausi.feature.FeatureAvailabilityPolicy.Visibility.VISIBLE_TOGGLEABLE;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.account.AppRole;
import at.jausi.feature.FeatureAvailabilityPolicy.Deployment;
import at.jausi.feature.FeatureAvailabilityPolicy.Hint;
import at.jausi.feature.FeatureAvailabilityPolicy.Preconditions;
import at.jausi.feature.FeatureAvailabilityPolicy.Rule;
import at.jausi.feature.FeatureAvailabilityPolicy.SessionAccess;
import at.jausi.feature.FeatureAvailabilityPolicy.Tier;
import at.jausi.feature.FeatureAvailabilityPolicy.Visibility;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class FeatureAvailabilityPolicyTest {
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private static final Set<FeatureAvailabilityPolicy.Environment> BOTH =
            Set.of(PRODUCTION, STAGING);
    private static final Preconditions ALLOWED = new Preconditions(true, true, true);
    private static final Map<String, Rule> REGISTRY =
            Map.of(
                    "basic", new Rule(BASIC, BOTH, VISIBLE_LOCKED, true),
                    "beta", new Rule(BETA, BOTH, VISIBLE_TOGGLEABLE, true),
                    "full", new Rule(FULL, BOTH, VISIBLE_TOGGLEABLE, true),
                    "staging-only", new Rule(FULL, Set.of(STAGING), VISIBLE_TOGGLEABLE, true),
                    "locked-off", new Rule(BASIC, BOTH, VISIBLE_LOCKED, false),
                    "hidden", new Rule(BASIC, BOTH, HIDDEN, false));

    @Test
    void productionStartsBasicAndOnlyTrustedAssignedTierWidensEligibility() {
        var policy = production();
        assertThat(policy.effectiveTier(session(null, false))).contains(BASIC);
        assertThat(policy.effectiveTier(session(BETA, false))).contains(BETA);
        assertThat(policy.effectiveTier(session(FULL, false))).contains(FULL);
        for (Tier tier : Tier.values()) {
            for (Tier minimum : Tier.values()) {
                var hint =
                        policy.evaluate(
                                minimum.name().toLowerCase(java.util.Locale.ROOT),
                                session(tier, false),
                                ALLOWED,
                                true);
                assertThat(hint.visibility() != HIDDEN).isEqualTo(tier.compareTo(minimum) >= 0);
            }
        }
        // A claimed preference never grants a higher tier.
        assertThat(policy.evaluate("full", session(null, false), ALLOWED, true))
                .isEqualTo(new Hint(HIDDEN, false));
    }

    @Test
    void stagingRequiresBothExplicitProtectedDeploymentAndAuthenticatedBoundary() {
        var stage = policy("STAGING", "true", "false");
        assertThat(stage.effectiveTier(session(null, true))).contains(FULL);
        assertThat(stage.effectiveTier(session(BASIC, true))).contains(BASIC);
        assertThat(stage.effectiveTier(session(FULL, false))).isEmpty();
        assertThat(stage.effectiveTier(new SessionAccess(0, USER, FULL, true))).isEmpty();
        assertThat(stage.effectiveTier(null)).isEmpty();
        assertThat(stage.evaluate("full", session(null, true), ALLOWED, null))
                .isEqualTo(new Hint(VISIBLE_TOGGLEABLE, true));
        assertThat(stage.evaluate("full", session(FULL, false), ALLOWED, true))
                .isEqualTo(new Hint(HIDDEN, false));
        assertThat(policy("STAGING", "false", "false").effectiveTier(session(FULL, true)))
                .isEmpty();
    }

    @Test
    void effectiveElevatedRolesGrantExposureTierButNotOtherPrivileges() {
        var policy = production();
        for (AppRole elevated : List.of(AppRole.ADMIN, AppRole.OWNER, AppRole.DEV)) {
            var current = new SessionAccess(1, Set.of(AppRole.USER, elevated), BASIC, false);
            assertThat(policy.effectiveTier(current)).contains(FULL);
            assertThat(current.effectiveRoles()).containsExactlyInAnyOrder(AppRole.USER, elevated);
            assertThat(policy.evaluate("staging-only", current, ALLOWED, true))
                    .isEqualTo(new Hint(HIDDEN, false));
            assertThat(policy.evaluate("full", current, new Preconditions(true, false, true), true))
                    .isEqualTo(new Hint(HIDDEN, false));
            assertThat(policy.evaluate("full", current, new Preconditions(true, true, false), true))
                    .isEqualTo(new Hint(HIDDEN, false));
        }
        var moderator = new SessionAccess(1, Set.of(AppRole.USER, AppRole.MODERATOR), null, false);
        assertThat(policy.effectiveTier(moderator)).contains(BASIC);
        assertThat(policy.effectiveTier(new SessionAccess(1, Set.of(AppRole.DEV), FULL, false)))
                .isEmpty();
        assertThat(policy.effectiveTier(new SessionAccess(1, null, FULL, false))).isEmpty();
    }

    @Test
    void invalidConfigurationAndGlobalKillSwitchOverrideEveryTier() {
        var production = List.of("PRODUCTION", "STAGING");
        var malformedEnvironments = Arrays.asList(null, "", "staging", "UNKNOWN", "PRODUCTION ");
        for (String environment : malformedEnvironments) {
            assertThat(policy(environment, "true", "false").effectiveTier(session(FULL, true)))
                    .isEmpty();
        }
        var hostname = policy("https://app-staging.jausi.at", "true", "false");
        assertThat(hostname.effectiveTier(session(FULL, true))).isEmpty();
        for (String environment : production) {
            String protectedStaging = "STAGING".equals(environment) ? "true" : "false";
            for (String kill : Arrays.asList(null, "", "TRUE", " true", "true")) {
                var killed = policy(environment, protectedStaging, kill);
                assertThat(killed.evaluate("basic", session(FULL, true), ALLOWED, true))
                        .isEqualTo(new Hint(HIDDEN, false));
            }
        }
        assertThat(policy("PRODUCTION", "true", "false").effectiveTier(session(FULL, true)))
                .isEmpty();
        assertThat(policy("STAGING", "TRUE", "false").effectiveTier(session(FULL, true)))
                .isEmpty();
    }

    @Test
    void allPreconditionsOverridePresentationTierAndPreference() {
        var policy = policy("STAGING", "true", "false");
        for (String key : REGISTRY.keySet()) {
            for (Preconditions prerequisites :
                    Arrays.asList(
                            null,
                            new Preconditions(false, true, true),
                            new Preconditions(true, false, true),
                            new Preconditions(true, true, false))) {
                assertThat(policy.evaluate(key, session(FULL, true), prerequisites, true))
                        .isEqualTo(new Hint(HIDDEN, false));
            }
        }
    }

    @Test
    void preferencesOnlyNarrowExposureAndHiddenHintsAreOmitted() {
        var policy = production();
        var session = session(BETA, false);
        assertThat(policy.evaluate("basic", session, ALLOWED, false))
                .isEqualTo(new Hint(VISIBLE_LOCKED, true));
        assertThat(policy.evaluate("locked-off", session, ALLOWED, true))
                .isEqualTo(new Hint(VISIBLE_LOCKED, false));
        var denied = new Preconditions(false, true, true);
        assertThat(policy.evaluate("locked-off", session, denied, true))
                .isEqualTo(new Hint(HIDDEN, false));
        assertThat(policy.evaluate("beta", session, ALLOWED, null))
                .isEqualTo(new Hint(VISIBLE_TOGGLEABLE, true));
        assertThat(policy.evaluate("beta", session, ALLOWED, false))
                .isEqualTo(new Hint(VISIBLE_TOGGLEABLE, false));
        assertThat(policy.evaluate("beta", session, ALLOWED, true))
                .isEqualTo(new Hint(VISIBLE_TOGGLEABLE, true));
        assertThat(policy.effectiveTier(session)).contains(BETA);

        var prerequisites =
                Map.of(
                        "basic", ALLOWED,
                        "beta", ALLOWED,
                        "full", ALLOWED,
                        "hidden", ALLOWED,
                        "locked-off", ALLOWED);
        var preferences = Map.of("beta", false, "full", true, "unknown", true);
        assertThat(policy.visibleHints(session, prerequisites, preferences))
                .containsExactly(
                        Map.entry("basic", new Hint(VISIBLE_LOCKED, true)),
                        Map.entry("beta", new Hint(VISIBLE_TOGGLEABLE, false)),
                        Map.entry("locked-off", new Hint(VISIBLE_LOCKED, false)));
        assertThat(policy.visibleHints(session, null, Map.of("basic", true))).isEmpty();
        assertThat(policy.evaluate(null, session, ALLOWED, true))
                .isEqualTo(new Hint(HIDDEN, false));
    }

    @Test
    void malformedRegistryDisablesEveryEntry() {
        var rule = new Rule(BASIC, BOTH, Visibility.VISIBLE_LOCKED, true);
        var invalid =
                new FeatureAvailabilityPolicy(
                        Deployment.parse("PRODUCTION", "false", "false"),
                        Map.of("basic", REGISTRY.get("basic"), "invalid key", rule));
        assertThat(invalid.evaluate("basic", session(FULL, false), ALLOWED, true))
                .isEqualTo(new Hint(HIDDEN, false));
    }

    private static SessionAccess session(Tier grant, boolean stagingAccess) {
        return new SessionAccess(1, USER, grant, stagingAccess);
    }

    private static FeatureAvailabilityPolicy production() {
        return policy("PRODUCTION", "false", "false");
    }

    private static FeatureAvailabilityPolicy policy(String env, String boundary, String kill) {
        return new FeatureAvailabilityPolicy(Deployment.parse(env, boundary, kill), REGISTRY);
    }
}
