package at.jausi.feature;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.time.Clock;
import java.util.List;
import java.util.Set;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class CookingLayoutService {
    enum Layout {
        ACCORDION,
        TABS,
        GUIDED
    }

    record View(Layout layout, long revision) {}

    private final CookingLayoutRepository settings;
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final Environment env;
    private final Clock clock;

    CookingLayoutService(
            CookingLayoutRepository settings,
            CurrentAccount current,
            CurrentRoles roles,
            Environment env,
            Clock clock) {
        this.settings = settings;
        this.current = current;
        this.roles = roles;
        this.env = env;
        this.clock = clock;
    }

    private boolean exact(String key, String value) {
        return value.equals(env.getProperty(key));
    }

    private void boundary() {
        boolean explicit =
                exact("jausi.features.controls.environment", "STAGING")
                        && exact("jausi.features.controls.protected-staging", "true");
        boolean hosted =
                env.getProperty("jausi.features.controls.environment") == null
                        && env.getProperty("jausi.features.controls.protected-staging") == null
                        && exact(
                                "spring.security.oauth2.client.provider.keycloak.issuer-uri",
                                "https://auth-staging.jausi.at/realms/jausi")
                        && exact("jausi.experience.full", "true");
        if (!explicit && !hosted)
            throw ApiException.notFound("Cooking layout experiment unavailable.");
    }

    private long authorize(boolean admin) {
        boundary();
        long actor = current.id();
        Set<AppRole> effective = roles.roles();
        if (!effective.contains(AppRole.USER)
                || (admin
                        && (!(exact("jausi.admin.console.enabled", "true")
                                        || exact("jausi.experience.full", "true"))
                                || !(effective.contains(AppRole.ADMIN)
                                        || effective.contains(AppRole.OWNER)))))
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Cooking layout unavailable.", List.of());
        return actor;
    }

    @Transactional(readOnly = true)
    View read(boolean admin) {
        authorize(admin);
        return view(settings.findById(1).orElseThrow());
    }

    @Transactional
    View change(Layout layout, long revision) {
        long actor = authorize(true);
        if (revision < 0 || revision >= 9_007_199_254_740_991L || layout == null)
            throw ApiException.validation("other", "INVALID");
        var setting = settings.locked().orElseThrow();
        if (setting.revision() != revision)
            throw ApiException.conflict("Cooking layout changed; reload.");
        if (!setting.layout().equals(layout.name()))
            setting.change(layout.name(), actor, clock.instant());
        if (authorize(true) != actor) throw ApiException.notFound("Session changed.");
        return view(setting);
    }

    private static View view(CookingLayoutSetting setting) {
        return new View(Layout.valueOf(setting.layout()), setting.revision());
    }
}
