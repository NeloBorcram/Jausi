package at.jausi.feature;

import at.jausi.feature.FeatureAvailabilityPolicy.Deployment;
import at.jausi.feature.FeatureAvailabilityPolicy.Environment;
import at.jausi.feature.FeatureAvailabilityPolicy.Hint;
import at.jausi.feature.FeatureAvailabilityPolicy.Preconditions;
import at.jausi.feature.FeatureAvailabilityPolicy.Rule;
import at.jausi.feature.FeatureAvailabilityPolicy.SessionAccess;
import at.jausi.feature.FeatureAvailabilityPolicy.Tier;
import at.jausi.feature.FeatureAvailabilityPolicy.Visibility;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Dormant selection policy only. The existing pantry remains the Quick baseline. No setting
 * authorizes a pantry request or expands the MVP data model.
 */
final class InventoryModePolicy {
    static final String DETAILED_FEATURE = "inventory-detailed";

    enum Mode {
        QUICK,
        DETAILED
    }

    /** Server-owned presentation choice; not a writable personal preference. */
    enum DetailedControl {
        HIDDEN,
        LOCKED_OFF,
        LOCKED_ON,
        TOGGLEABLE
    }

    record Decision(Mode mode, Optional<Hint> detailedHint) {}

    private final FeatureAvailabilityPolicy features;
    private final boolean detailedScopeApproved;

    /**
     * Approval of ADR-0023 alone does not approve the Detailed inventory scope. A future trusted
     * caller must separately establish that decision; there is no runtime registration.
     */
    InventoryModePolicy(
            Deployment deployment, DetailedControl control, boolean detailedScopeApproved) {
        this.detailedScopeApproved = detailedScopeApproved;
        features = new FeatureAvailabilityPolicy(deployment, registry(control));
    }

    Decision resolve(SessionAccess session, Preconditions preconditions, Mode preferredMode) {
        // Quick is an existing workflow, not an experiment. A preference can choose only an
        // independently eligible Detailed view and must never block the original workflow.
        Hint hint =
                features.evaluate(
                        DETAILED_FEATURE,
                        session,
                        detailedScopeApproved ? preconditions : null,
                        preferredMode == Mode.DETAILED);
        if (hint.visibility() == Visibility.HIDDEN) {
            return new Decision(Mode.QUICK, Optional.empty());
        }
        Mode selected =
                hint.enabled() && preferredMode == Mode.DETAILED ? Mode.DETAILED : Mode.QUICK;
        return new Decision(selected, Optional.of(hint));
    }

    private static Map<String, Rule> registry(DetailedControl control) {
        DetailedControl chosen = control == null ? DetailedControl.HIDDEN : control;
        Visibility visibility =
                switch (chosen) {
                    case HIDDEN -> Visibility.HIDDEN;
                    case LOCKED_OFF, LOCKED_ON -> Visibility.VISIBLE_LOCKED;
                    case TOGGLEABLE -> Visibility.VISIBLE_TOGGLEABLE;
                };
        boolean enabled =
                chosen == DetailedControl.LOCKED_ON || chosen == DetailedControl.TOGGLEABLE;
        // Development-only until the separately approved scope and maturity gates are met.
        return Map.of(
                DETAILED_FEATURE,
                new Rule(Tier.FULL, Set.of(Environment.STAGING), visibility, enabled));
    }
}
