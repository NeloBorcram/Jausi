package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import at.jausi.web.ApiException;
import org.springframework.stereotype.Component;

/** Server-side audience enforcement for every shopping operation, not a UI display hint. */
@Component
public class ShoppingAccess {
    private final CurrentAccount current;
    private final ExperienceFlagService flags;

    ShoppingAccess(CurrentAccount current, ExperienceFlagService flags) {
        this.current = current;
        this.flags = flags;
    }

    public void requireEnabled() {
        if (!flags.enabled(ExperienceFlagBoundary.SHOPPING, current.id())) {
            throw ApiException.notFound("Shopping lists are unavailable.");
        }
    }
}
