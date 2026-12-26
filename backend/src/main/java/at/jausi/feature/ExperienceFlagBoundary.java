package at.jausi.feature;

import java.util.List;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Runtime UI controls never override deployment, safety or privacy approval. */
@Component
public class ExperienceFlagBoundary {
    static final List<String> KEYS = List.of("preference-wizard");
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
                    && exact("jausi.profile.enabled", "true");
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
