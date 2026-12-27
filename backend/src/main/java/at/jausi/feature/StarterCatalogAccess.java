package at.jausi.feature;

import at.jausi.account.CurrentAccount;
import at.jausi.web.ApiException;

import org.springframework.stereotype.Component;

/** Preserve the legacy example catalogue while respecting explicit audience restrictions. */
@Component
public class StarterCatalogAccess {
    private final CurrentAccount current;
    private final ExperienceFlagService flags;

    StarterCatalogAccess(CurrentAccount current, ExperienceFlagService flags) {
        this.current = current;
        this.flags = flags;
    }

    public long requireEnabled() {
        long actor = current.id();
        if (!flags.exposure(actor).getOrDefault("starter-catalog", true) || current.id() != actor) {
            throw ApiException.notFound("Example recipes are unavailable.");
        }
        return actor;
    }
}
