package at.jausi.feature;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ExperienceFlagService {
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final ExperienceFlagBoundary boundary;
    private final ExperienceFlagStore store;
    private final Environment configuration;

    ExperienceFlagService(
            CurrentAccount current,
            CurrentRoles roles,
            ExperienceFlagBoundary boundary,
            ExperienceFlagStore store,
            Environment configuration) {
        this.current = current;
        this.roles = roles;
        this.boundary = boundary;
        this.store = store;
        this.configuration = configuration;
    }

    @Transactional(readOnly = true)
    List<ExperienceFlagStore.Setting> readAdmin() {
        long actor = requireAdmin();
        List<ExperienceFlagStore.Setting> result = new ArrayList<>();
        for (String key : ExperienceFlagBoundary.KEYS) {
            if (boundary.enabled(key)) result.add(store.read(key));
        }
        checkAdmin(actor);
        return List.copyOf(result);
    }

    @Transactional
    ExperienceFlagStore.Setting change(String key, ExperienceAudience audience, long revision) {
        long actor = requireAdmin();
        if (!boundary.enabled(key)) throw forbidden();
        if (audience == null || revision < 0 || revision >= 9_007_199_254_740_991L) {
            throw ApiException.validation("other", "INVALID");
        }
        ExperienceFlagStore.Setting result = store.change(key, audience, revision, actor);
        checkAdmin(actor);
        if (!boundary.enabled(key)) throw forbidden();
        return result;
    }

    /** Display hint only; no scope or domain permission is conferred by this result. */
    boolean enabled(String key, long actor) {
        if (!boundary.enabled(key) || actor <= 0) return false;
        try {
            if (current.id() != actor || !roles.roles().contains(AppRole.USER)) return false;
            return audienceAllows(key, actor);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    /**
     * Existing UI paths keep their defaults only while runtime controls are explicitly disabled.
     * A configured or malformed runtime setting fails closed for every optional path.
     * The wizard has its own effective hint, including its independent startup rollout.
     */
    Map<String, Boolean> exposure(long actor) {
        var result = hiddenPaths();
        try {
            String configured =
                    configuration.getProperty("jausi.experience.controls.enabled", "false");
            if ("false".equals(configured)) return Map.of();
            if (!"true".equals(configured)
                    || actor <= 0
                    || current.id() != actor
                    || !roles.roles().contains(AppRole.USER)) {
                return Map.copyOf(result);
            }
            for (String key : ExperienceFlagBoundary.PATH_KEYS) {
                if (boundary.enabled(key)) result.put(key, audienceAllows(key, actor));
            }
            return current.id() == actor ? Map.copyOf(result) : Map.copyOf(hiddenPaths());
        } catch (RuntimeException unavailable) {
            return Map.copyOf(hiddenPaths());
        }
    }

    private static Map<String, Boolean> hiddenPaths() {
        Map<String, Boolean> result = new LinkedHashMap<>();
        for (String key : ExperienceFlagBoundary.PATH_KEYS) result.put(key, false);
        return result;
    }

    // Independent repository reads avoid a failed optional hint poisoning the other hints
    // through an enclosing rollback-only transaction.
    private boolean audienceAllows(String key, long actor) {
        try {
            ExperienceFlagStore.Setting setting = store.read(key);
            if (setting == null || !key.equals(setting.key())) return false;
            var created =
                    setting.audience() == ExperienceAudience.NEW ? store.createdAt(actor) : null;
            return setting.audience().includes(created, setting.enabledAt())
                    && current.id() == actor
                    && boundary.enabled(key);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    private long requireAdmin() {
        if (!"true".equals(configuration.getProperty("jausi.admin.console.enabled"))) {
            throw forbidden();
        }
        long actor = current.id();
        if (actor <= 0) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        Set<AppRole> effective = roles.roles();
        if (!effective.contains(AppRole.USER)
                || (!effective.contains(AppRole.ADMIN) && !effective.contains(AppRole.OWNER))) {
            throw forbidden();
        }
        if (current.id() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        return actor;
    }

    private void checkAdmin(long actor) {
        if (requireAdmin() != actor) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
    }

    private static ApiException forbidden() {
        return new ApiException(
                HttpStatus.FORBIDDEN, "FORBIDDEN", "Experience control unavailable.", List.of());
    }
}
