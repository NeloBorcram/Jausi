package at.jausi.feature;

import java.util.List;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Runtime UI controls never override deployment, safety or privacy approval. */
@Component
public class ExperienceFlagBoundary {
    static final List<String> KEYS =
            List.of(
                    PreferenceWizardPolicy.FEATURE,
                    "starter-catalog",
                    "starter-variants",
                    "starter-pantry-matching",
                    "pantry-quick-start");
    static final List<String> PATH_KEYS =
            KEYS.stream().filter(key -> !PreferenceWizardPolicy.FEATURE.equals(key)).toList();
    private static final String PREFIX = "jausi.features.controls.";
    private final Environment configuration;
    private final FeaturePolicy rollout;

    ExperienceFlagBoundary(Environment configuration, FeaturePolicy rollout) {
        this.configuration = configuration;
        this.rollout = rollout;
    }

    boolean enabled(String key) {
        if (key == null || !KEYS.contains(key)) return false;
        try {
            return exact("jausi.experience.controls.enabled", "true")
                    && exact(PREFIX + "environment", "STAGING")
                    && exact(PREFIX + "protected-staging", "true")
                    && !rollout.killed()
                    && exact(PREFIX + key + ".exposure-approved", "true")
                    && exact(PREFIX + key + ".security-approved", "true")
                    && exact(PREFIX + key + ".privacy-approved", "true")
                    && (!PreferenceWizardPolicy.FEATURE.equals(key)
                            || exact("jausi.profile.enabled", "true"));
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    /** Additional approval for processing per-account audience memberships. */
    public boolean targetingEnabled() {
        try {
            return anyEnabled()
                    && exact("jausi.experience.targets.enabled", "true")
                    && exact("jausi.experience.targets.exposure-approved", "true")
                    && exact("jausi.experience.targets.security-approved", "true")
                    && exact("jausi.experience.targets.privacy-approved", "true");
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    public boolean adminTargetingEnabled() {
        try {
            return targetingEnabled()
                    && exact("jausi.admin.console.enabled", "true")
                    && exact("jausi.admin.users.enabled", "true")
                    && exact("jausi.admin.audit.enabled", "true");
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    public boolean anyEnabled() {
        return KEYS.stream().anyMatch(this::enabled);
    }

    private boolean exact(String key, String value) {
        return value.equals(configuration.getProperty(key));
    }
}
