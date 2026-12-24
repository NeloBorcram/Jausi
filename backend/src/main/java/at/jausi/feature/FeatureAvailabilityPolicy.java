package at.jausi.feature;

import at.jausi.account.AppRole;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/** Dormant ADR-0023 policy prototype. Exposure is never authorization for an operation. */
final class FeatureAvailabilityPolicy {
    private static final Pattern NAME = Pattern.compile("[a-z][a-z0-9-]{0,63}");
    private static final Set<AppRole> FULL_ROLES =
            Set.of(AppRole.DEV, AppRole.ADMIN, AppRole.OWNER);

    enum Tier {
        BASIC,
        BETA,
        FULL
    }

    enum Environment {
        PRODUCTION,
        STAGING,
        UNKNOWN
    }

    enum Visibility {
        HIDDEN,
        VISIBLE_LOCKED,
        VISIBLE_TOGGLEABLE
    }

    record Deployment(Environment environment, boolean protectedStaging, boolean killSwitch) {
        static Deployment parse(String environment, String protectedStaging, String killSwitch) {
            if (!("true".equals(killSwitch) || "false".equals(killSwitch))
                    || !("true".equals(protectedStaging) || "false".equals(protectedStaging))) {
                return invalid();
            }
            boolean killed = "true".equals(killSwitch);
            if ("PRODUCTION".equals(environment) && "false".equals(protectedStaging)) {
                return new Deployment(Environment.PRODUCTION, false, killed);
            }
            if ("STAGING".equals(environment) && "true".equals(protectedStaging)) {
                return new Deployment(Environment.STAGING, true, killed);
            }
            return invalid();
        }

        private static Deployment invalid() {
            return new Deployment(Environment.UNKNOWN, false, true);
        }
    }

    /** Values must come from the validated session, server grant and boundary verification. */
    record SessionAccess(
            long accountId, Set<AppRole> effectiveRoles, Tier grantedTier, boolean stagingAccess) {
        SessionAccess {
            effectiveRoles = effectiveRoles == null ? Set.of() : Set.copyOf(effectiveRoles);
        }
    }

    /** A registered feature; the caller must never construct this from a preference request. */
    record Rule(
            Tier minimumTier,
            Set<Environment> environments,
            Visibility visibility,
            boolean serverEnabled) {
        Rule {
            environments = Set.copyOf(environments);
        }
    }

    /** These inputs are independent server decisions, not values in the user's profile. */
    record Preconditions(
            boolean exposureApproved, boolean securityApproved, boolean privacyApproved) {
        boolean allowed() {
            return exposureApproved && securityApproved && privacyApproved;
        }
    }

    record Hint(Visibility visibility, boolean enabled) {}

    private static final Hint HIDDEN = new Hint(Visibility.HIDDEN, false);
    private final Deployment deployment;
    private final Map<String, Rule> registry;

    FeatureAvailabilityPolicy(Deployment deployment, Map<String, Rule> registry) {
        this.deployment = deployment == null ? Deployment.invalid() : deployment;
        this.registry = validatedRegistry(registry);
    }

    Optional<Tier> effectiveTier(SessionAccess session) {
        if (deployment.killSwitch()
                || session == null
                || session.accountId() <= 0
                || !session.effectiveRoles().contains(AppRole.USER)) {
            return Optional.empty();
        }
        Tier defaultTier;
        if (deployment.environment() == Environment.PRODUCTION && !deployment.protectedStaging()) {
            defaultTier = Tier.BASIC;
        } else if (deployment.environment() == Environment.STAGING
                && deployment.protectedStaging()
                && session.stagingAccess()) {
            defaultTier = Tier.FULL;
        } else {
            return Optional.empty();
        }
        if (session.effectiveRoles().stream().anyMatch(FULL_ROLES::contains)) {
            return Optional.of(Tier.FULL);
        }
        return Optional.of(session.grantedTier() == null ? defaultTier : session.grantedTier());
    }

    Hint evaluate(
            String feature,
            SessionAccess session,
            Preconditions preconditions,
            Boolean preference) {
        Tier tier = effectiveTier(session).orElse(null);
        Rule rule = feature == null ? null : registry.get(feature);
        if (tier == null
                || rule == null
                || preconditions == null
                || !preconditions.allowed()
                || !rule.environments().contains(deployment.environment())
                || tier.compareTo(rule.minimumTier()) < 0
                || rule.visibility() == Visibility.HIDDEN) {
            return HIDDEN;
        }
        // A preference can only opt out of an already allowed feature or restore that exposure.
        boolean enabled =
                rule.serverEnabled()
                        && (rule.visibility() == Visibility.VISIBLE_LOCKED
                                || !Boolean.FALSE.equals(preference));
        return new Hint(rule.visibility(), enabled);
    }

    /** Hidden features are omitted completely from a future UI hint response. */
    Map<String, Hint> visibleHints(
            SessionAccess session,
            Map<String, Preconditions> prerequisites,
            Map<String, Boolean> preferences) {
        Map<String, Hint> result = new LinkedHashMap<>();
        registry.keySet().stream()
                .sorted()
                .forEach(feature -> {
                    Hint hint =
                            evaluate(
                                    feature,
                                    session,
                                    prerequisites == null ? null : prerequisites.get(feature),
                                    preferences == null ? null : preferences.get(feature));
                    if (hint.visibility() != Visibility.HIDDEN) result.put(feature, hint);
                });
        return Collections.unmodifiableMap(result);
    }

    private static Map<String, Rule> validatedRegistry(Map<String, Rule> registry) {
        if (registry == null || registry.size() > 128) return Map.of();
        try {
            var copy = Map.copyOf(registry);
            if (copy.entrySet().stream()
                    .anyMatch(entry ->
                            !NAME.matcher(entry.getKey()).matches()
                                    || entry.getValue().minimumTier() == null
                                    || entry.getValue().visibility() == null
                                    || (!entry.getValue().serverEnabled()
                                            && entry.getValue().visibility()
                                                    == Visibility.VISIBLE_TOGGLEABLE)
                                    || entry.getValue()
                                            .environments()
                                            .contains(Environment.UNKNOWN))) {
                return Map.of();
            }
            return copy;
        } catch (IllegalArgumentException | NullPointerException malformed) {
            return Map.of();
        }
    }
}
