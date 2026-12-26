package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Optional setup visibility only. Profile operations retain their independent server-side gate. */
@Component
final class PreferenceWizardPolicy {
    static final String FEATURE = "preference-wizard";
    private static final String CONTROLS = "jausi.features.controls.";
    private static final String AUDIENCE = "jausi.profile.wizard.audience";
    private final CurrentAccount account;
    private final CurrentRoles roles;
    private final FeaturePolicy rollout;
    private final Environment configuration;
    private final ExperienceFlagService experience;

    PreferenceWizardPolicy(
            CurrentAccount account,
            CurrentRoles roles,
            FeaturePolicy rollout,
            Environment configuration) {
        this(account, roles, rollout, configuration, null);
    }

    @Autowired
    PreferenceWizardPolicy(
            CurrentAccount account,
            CurrentRoles roles,
            FeaturePolicy rollout,
            Environment configuration,
            ExperienceFlagService experience) {
        this.account = account;
        this.roles = roles;
        this.rollout = rollout;
        this.configuration = configuration;
        this.experience = experience;
    }

    boolean enabled() {
        try {
            if (exact("jausi.experience.full", "true")) {
                long actor = account.id();
                return actor > 0 && audienceAllows(actor) && account.id() == actor;
            }
            if (!exact("jausi.profile.enabled", "true")
                    || !exact(CONTROLS + "enabled", "true")
                    || !exact(CONTROLS + "environment", "STAGING")
                    || !exact(CONTROLS + "protected-staging", "true")
                    || !exact(CONTROLS + FEATURE + ".exposure-approved", "true")
                    || !exact(CONTROLS + FEATURE + ".security-approved", "true")
                    || !exact(CONTROLS + FEATURE + ".privacy-approved", "true")
                    || rollout.killed()) {
                return false;
            }
            long actor = account.id();
            return audienceAllows(actor)
                    && rollout.enabled(FEATURE, actor, roles.roles())
                    && account.id() == actor;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    /** The audience is a separate trusted server decision, not a role or a browser preference. */
    boolean audienceAllows(long actor) {
        if (actor <= 0) return false;
        String runtime = configuration.getProperty("jausi.experience.controls.enabled", "false");
        if (exact("jausi.experience.full", "true") || "true".equals(runtime)) {
            return experience != null && experience.enabled(FEATURE, actor);
        }
        // A malformed explicit flag may not fall back to broader startup exposure.
        return "false".equals(runtime) && exact(AUDIENCE, "ALL");
    }

    private boolean exact(String key, String value) {
        return value.equals(configuration.getProperty(key));
    }
}
