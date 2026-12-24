package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import org.springframework.stereotype.Component;

/**
 * Evaluates feature exposure from the current authenticated session. It does not authorize an
 * operation; callers must retain their own authentication and authorization checks.
 */
@Component
public final class CurrentFeatureRollout {
    private final CurrentAccount account;
    private final CurrentRoles roles;
    private final FeaturePolicy policy;

    CurrentFeatureRollout(CurrentAccount account, CurrentRoles roles, FeaturePolicy policy) {
        this.account = account;
        this.roles = roles;
        this.policy = policy;
    }

    public boolean enabled(String feature) {
        try {
            long actor = account.id();
            if (actor <= 0) return false;
            var effectiveRoles = roles.roles();
            // The account binding must still be current after resolving effective roles.
            if (account.id() != actor) return false;
            return policy.enabled(feature, actor, effectiveRoles);
        } catch (RuntimeException unavailable) {
            // Feature exposure must fail closed if session or role evaluation is unavailable.
            return false;
        }
    }
}
