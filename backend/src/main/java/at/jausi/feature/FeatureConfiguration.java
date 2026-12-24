package at.jausi.feature;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Validates an entire server-owned rollout configuration before exposing any feature. */
public final class FeatureConfiguration {
    private static final Pattern NAME = Pattern.compile("[a-z][a-z0-9-]{0,63}");
    private static final Pattern ACCOUNT_ID = Pattern.compile("[1-9][0-9]{0,18}");
    private static final int MAX_FEATURES = 128;
    private static final int MAX_COHORT = 1000;
    private static final int MAX_RULE_LENGTH = 20007;

    private final boolean valid;
    private final FeaturePolicy policy;

    private FeatureConfiguration(boolean valid, FeaturePolicy policy) {
        this.valid = valid;
        this.policy = policy;
    }

    /**
     * Accepts only an explicit allowlist, a canonical boolean and canonical rule strings. Invalid
     * input disables every feature; no partial configuration or fallback is applied.
     */
    public static FeatureConfiguration parse(
            Set<String> knownFeatures, String killSwitch, Map<String, String> configuredRules) {
        if (knownFeatures == null
                || configuredRules == null
                || knownFeatures.size() > MAX_FEATURES
                || configuredRules.size() > MAX_FEATURES
                || !("true".equals(killSwitch) || "false".equals(killSwitch))) {
            return invalid();
        }
        try {
            Set<String> registry = Set.copyOf(knownFeatures);
            if (registry.stream().anyMatch(name -> !NAME.matcher(name).matches())) return invalid();
            Map<String, FeaturePolicy.Rule> rules = new HashMap<>();
            for (var entry : Map.copyOf(configuredRules).entrySet()) {
                if (!registry.contains(entry.getKey())) return invalid();
                FeaturePolicy.Rule rule = parseRule(entry.getValue());
                if (rule == null) return invalid();
                rules.put(entry.getKey(), rule);
            }
            return new FeatureConfiguration(
                    true, new FeaturePolicy("true".equals(killSwitch), rules));
        } catch (IllegalArgumentException | NullPointerException malformed) {
            return invalid();
        }
    }

    private static FeaturePolicy.Rule parseRule(String input) {
        if (input.length() > MAX_RULE_LENGTH) return null;
        return switch (input) {
            case "OFF" -> rule(FeaturePolicy.Mode.OFF);
            case "DEV" -> rule(FeaturePolicy.Mode.DEV);
            case "ALL" -> rule(FeaturePolicy.Mode.ALL);
            default -> parseCohort(input);
        };
    }

    private static FeaturePolicy.Rule rule(FeaturePolicy.Mode mode) {
        return new FeaturePolicy.Rule(mode, Set.of());
    }

    private static FeaturePolicy.Rule parseCohort(String input) {
        if (!input.startsWith("COHORT:")) return null;
        String[] parts = input.substring("COHORT:".length()).split(",", -1);
        if (parts.length > MAX_COHORT) return null;
        Set<Long> cohort = new HashSet<>();
        for (String part : parts) {
            if (!ACCOUNT_ID.matcher(part).matches() || !cohort.add(Long.parseLong(part))) {
                return null;
            }
        }
        return new FeaturePolicy.Rule(FeaturePolicy.Mode.COHORT, cohort);
    }

    private static FeatureConfiguration invalid() {
        return new FeatureConfiguration(false, new FeaturePolicy(true, Map.of()));
    }

    public boolean valid() {
        return valid;
    }

    public FeaturePolicy policy() {
        return policy;
    }
}
