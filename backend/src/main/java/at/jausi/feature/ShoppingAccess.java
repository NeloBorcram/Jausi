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

    public void requireOwnerSharingEnabled() {
        requireEnabled();
        if (!flags.enabled(ExperienceFlagBoundary.SHOPPING_GUEST, current.id())) {
            throw ApiException.notFound("Shopping guest links are unavailable.");
        }
    }

    /** Caller must first verify the opaque capability against its persisted list. */
    public void requireDelegatedOwner(long ownerId) {
        if (!flags.delegatedShoppingAllowed(ownerId)) {
            throw ApiException.notFound("Shopping guest link not found.");
        }
    }

    public void requireHouseholdEnabled() {
        requireEnabled();
        if (!flags.enabled(ExperienceFlagBoundary.HOUSEHOLD, current.id())) {
            throw ApiException.notFound("Household invitations are unavailable.");
        }
    }

    public void requireHouseholdOwner(long ownerId) {
        if (!flags.delegatedHouseholdAllowed(ownerId)) {
            throw ApiException.notFound("Household invitation not found.");
        }
    }

    public void requireEnabled() {
        if (!flags.enabled(ExperienceFlagBoundary.SHOPPING, current.id())) {
            throw ApiException.notFound("Shopping lists are unavailable.");
        }
    }
}
