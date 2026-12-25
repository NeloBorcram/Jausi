package at.jausi.feature;

import at.jausi.account.AppRole;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** Immutable server-side rollout evaluation, not a permission check. */
public final class FeaturePolicy {
    public enum Mode {
        OFF,
        DEV,
        COHORT,
        ALL
    }

    public record Rule(Mode mode, Set<Long> cohort) {
        public Rule {
            Objects.requireNonNull(mode);
            cohort = Set.copyOf(cohort);
        }
    }

    private final boolean killSwitch;
    private final Map<String, Rule> rules;

    public FeaturePolicy(boolean killSwitch, Map<String, Rule> rules) {
        this.killSwitch = killSwitch;
        this.rules = Map.copyOf(rules);
    }

    boolean killed() {
        return killSwitch;
    }

    /**
     * Evaluates exposure using a trusted application account ID and its current effective roles.
     * Callers must still perform their own authorization before executing an operation.
     */
    public boolean enabled(String feature, long actor, Set<AppRole> effectiveRoles) {
        if (killSwitch
                || feature == null
                || feature.isBlank()
                || actor <= 0
                || effectiveRoles == null
                || !effectiveRoles.contains(AppRole.USER)) {
            return false;
        }
        Rule rule = rules.get(feature);
        if (rule == null) {
            return false;
        }
        return switch (rule.mode()) {
            case OFF -> false;
            case DEV -> effectiveRoles.contains(AppRole.DEV);
            case COHORT -> rule.cohort().contains(actor);
            case ALL -> true;
        };
    }
}
