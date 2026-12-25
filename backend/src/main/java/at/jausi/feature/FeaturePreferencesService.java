package at.jausi.feature;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.feature.FeatureAvailabilityPolicy.Deployment;
import at.jausi.feature.FeatureAvailabilityPolicy.Environment;
import at.jausi.feature.FeatureAvailabilityPolicy.Hint;
import at.jausi.feature.FeatureAvailabilityPolicy.Preconditions;
import at.jausi.feature.FeatureAvailabilityPolicy.Rule;
import at.jausi.feature.FeatureAvailabilityPolicy.SessionAccess;
import at.jausi.feature.FeatureAvailabilityPolicy.Tier;
import at.jausi.feature.FeatureAvailabilityPolicy.Visibility;
import at.jausi.web.ApiException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Staging-only personal opt-outs narrow an existing rollout; they never grant access. */
@Service
class FeaturePreferencesService {
    static final String FEATURE = "developer-preview";
    private static final String PREFIX = "jausi.features.controls.";
    private final CurrentAccount account;
    private final CurrentRoles roles;
    private final FeaturePolicy rollout;
    private final FeaturePreferenceStore store;
    private final org.springframework.core.env.Environment configuration;

    FeaturePreferencesService(
            CurrentAccount account,
            CurrentRoles roles,
            FeaturePolicy rollout,
            FeaturePreferenceStore store,
            org.springframework.core.env.Environment configuration) {
        this.account = account;
        this.roles = roles;
        this.rollout = rollout;
        this.store = store;
        this.configuration = configuration;
    }

    /** An invalid explicit control configuration must not fall back to a broader rollout. */
    boolean configured() {
        return !"false".equals(configuration.getProperty(PREFIX + "enabled", "false"));
    }

    @Transactional(readOnly = true)
    Snapshot read() {
        if (!boundary()) return Snapshot.empty();
        try {
            Evaluation current = evaluation();
            Hint hint = current.hint(null);
            if (hint.visibility() == Visibility.HIDDEN) return Snapshot.empty();
            if (hint.visibility() == Visibility.VISIBLE_TOGGLEABLE) {
                requireBinding(current.actor());
                Map<String, Boolean> choices = store.read(current.actor());
                requireBinding(current.actor());
                hint = current.hint(choices.get(FEATURE));
            }
            return new Snapshot(
                    current.policy().effectiveTier(current.session()).orElseThrow().name(),
                    List.of(new Control(FEATURE, hint.visibility().name(), hint.enabled())));
        } catch (AuthenticationCredentialsNotFoundException invalid) {
            throw invalid;
        } catch (RuntimeException unavailable) {
            throw unavailable();
        }
    }

    @Transactional
    Snapshot change(String feature, boolean enabled) {
        if (!FEATURE.equals(feature)) throw ApiException.validation("other", "INVALID");
        if (!boundary()) throw forbidden();
        try {
            Snapshot before = read();
            if (before.features().stream()
                    .noneMatch(control ->
                            Visibility.VISIBLE_TOGGLEABLE.name().equals(control.visibility()))) {
                throw forbidden();
            }
            Evaluation current = evaluation();
            if (current.hint(null).visibility() != Visibility.VISIBLE_TOGGLEABLE) {
                throw forbidden();
            }
            requireBinding(current.actor());
            store.write(current.actor(), FEATURE, enabled);
            requireBinding(current.actor());
            Snapshot result = read();
            requireBinding(current.actor());
            // A lost role or approval cannot be represented as a successful personal choice.
            if (result.features().isEmpty()) throw forbidden();
            if (result.features().get(0).enabled() != enabled) throw unavailable();
            return result;
        } catch (AuthenticationCredentialsNotFoundException | ApiException expected) {
            throw expected;
        } catch (RuntimeException unavailable) {
            throw unavailable();
        }
    }

    boolean enabled(String feature) {
        if (!FEATURE.equals(feature)) return false;
        try {
            return read().features().stream().anyMatch(Control::enabled);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    private boolean boundary() {
        return exact("enabled", "true")
                && (staging() || production())
                && !rollout.killed()
                && exact(FEATURE + ".exposure-approved", "true")
                && exact(FEATURE + ".security-approved", "true")
                && exact(FEATURE + ".privacy-approved", "true");
    }

    private boolean staging() {
        return exact("environment", "STAGING") && exact("protected-staging", "true");
    }

    private boolean production() {
        return exact("environment", "PRODUCTION")
                && exact("protected-staging", "false")
                && exact("production-approved", "true");
    }

    private boolean exact(String key, String value) {
        return value.equals(configuration.getProperty(PREFIX + key));
    }

    private Evaluation evaluation() {
        long actor = account.id();
        Set<AppRole> effectiveRoles = Set.copyOf(roles.roles());
        requireBinding(actor);
        Visibility visibility;
        try {
            visibility =
                    Visibility.valueOf(
                            configuration.getProperty(PREFIX + FEATURE + ".visibility", "HIDDEN"));
        } catch (IllegalArgumentException invalid) {
            visibility = Visibility.HIDDEN;
        }
        boolean eligible = rollout.enabled(FEATURE, actor, effectiveRoles);
        var policy =
                new FeatureAvailabilityPolicy(
                        Deployment.parse(
                                staging() ? "STAGING" : "PRODUCTION",
                                staging() ? "true" : "false",
                                "false"),
                        Map.of(
                                FEATURE,
                                new Rule(
                                        Tier.FULL,
                                        Set.of(
                                                staging()
                                                        ? Environment.STAGING
                                                        : Environment.PRODUCTION),
                                        visibility,
                                        eligible)));
        return new Evaluation(actor, new SessionAccess(actor, effectiveRoles, null, true), policy);
    }

    private void requireBinding(long actor) {
        if (actor <= 0 || account.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session binding");
        }
    }

    private static ApiException forbidden() {
        return new ApiException(
                HttpStatus.FORBIDDEN, "FORBIDDEN", "Feature control unavailable.", List.of());
    }

    private static ApiException unavailable() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "INTERNAL",
                "Feature preference unavailable.",
                List.of());
    }

    record Snapshot(String tier, List<Control> features) {
        static Snapshot empty() {
            return new Snapshot(null, List.of());
        }
    }

    record Control(String key, String visibility, boolean enabled) {}

    private record Evaluation(long actor, SessionAccess session, FeatureAvailabilityPolicy policy) {
        Hint hint(Boolean preference) {
            return policy.evaluate(
                    FEATURE, session, new Preconditions(true, true, true), preference);
        }
    }
}
