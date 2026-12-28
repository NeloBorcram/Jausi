package at.jausi.feature;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class ExperienceFlagService {
    static final int MAX_TARGETS = 100;
    private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;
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

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    List<ExperienceFlagStore.Setting> readAdmin() {
        long actor = requireAdmin();
        boolean includeTargets = adminTargetingAllowed();
        List<ExperienceFlagStore.Setting> result = new ArrayList<>();
        for (String key : ExperienceFlagBoundary.KEYS) {
            if (!boundary.enabled(key)) continue;
            var setting = effectiveSetting(store.read(key));
            if (includeTargets && setting.audience() == ExperienceAudience.SELECTED) {
                setting = setting.withTargets(store.targetIds(key));
            }
            result.add(setting);
        }
        checkAdmin(actor);
        if (includeTargets && !adminTargetingAllowed()) throw forbidden();
        return List.copyOf(result);
    }

    @Transactional
    ExperienceFlagStore.Setting change(String key, ExperienceAudience audience, long revision) {
        return changeInternal(key, audience, revision, null);
    }

    @Transactional
    ExperienceFlagStore.Setting change(
            String key, ExperienceAudience audience, long revision, List<Long> targetIds) {
        return changeInternal(key, audience, revision, targetIds);
    }

    private ExperienceFlagStore.Setting changeInternal(
            String key, ExperienceAudience audience, long revision, List<Long> targetIds) {
        long actor = requireAdmin();
        if (!boundary.enabled(key)) throw forbidden();
        if (audience == null) throw ApiException.validation("other", "INVALID");
        validateRevision(revision);
        boolean targeted =
                audience == ExperienceAudience.BETA || audience == ExperienceAudience.SELECTED;
        if (targeted && !adminTargetingAllowed()) throw forbidden();
        if ((audience == ExperienceAudience.SELECTED) != (targetIds != null)) {
            throw ApiException.validation("targetIds", "INVALID");
        }
        ExperienceFlagStore.Setting result =
                audience == ExperienceAudience.SELECTED
                        ? store.change(key, audience, revision, actor, validatedTargets(targetIds))
                        : store.change(key, audience, revision, actor);
        checkAdmin(actor);
        if (!boundary.enabled(key) || (targeted && !adminTargetingAllowed())) throw forbidden();
        return result;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ExperienceFlagStore.BetaRoster readBeta() {
        long actor = requireTargetAdmin();
        var result = store.readBeta();
        checkTargetAdmin(actor);
        return result;
    }

    @Transactional
    ExperienceFlagStore.BetaRoster changeBeta(long revision, List<Long> targetIds) {
        long actor = requireTargetAdmin();
        validateRevision(revision);
        var result = store.changeBeta(revision, validatedTargets(targetIds), actor);
        checkTargetAdmin(actor);
        return result;
    }

    record BetaChange(ExperienceFlagStore.BetaRoster roster, List<Long> newlyAdded, long actor) {}

    /** Return the exact membership delta; notification is deliberately outside this transaction. */
    @Transactional
    BetaChange changeBetaWithNotifications(long revision, List<Long> targetIds, boolean notify) {
        long actor = requireTargetAdmin();
        validateRevision(revision);
        List<Long> targets = validatedTargets(targetIds);
        var before = store.readBeta();
        if (before.revision() != revision)
            throw ApiException.conflict("Beta roster changed; refresh.");
        var result = store.changeBeta(revision, targets, actor);
        checkTargetAdmin(actor);
        Set<Long> previous = Set.copyOf(before.targetIds());
        List<Long> newlyAdded =
                notify
                        ? result.targetIds().stream().filter(id -> !previous.contains(id)).toList()
                        : List.of();
        return new BetaChange(result, newlyAdded, actor);
    }

    private static void validateRevision(long revision) {
        if (revision < 0 || revision >= MAX_SAFE_INTEGER) {
            throw ApiException.validation("other", "INVALID");
        }
    }

    private static List<Long> validatedTargets(List<Long> targetIds) {
        if (targetIds == null || targetIds.size() > MAX_TARGETS) {
            throw ApiException.validation("targetIds", "INVALID");
        }
        Set<Long> unique = new HashSet<>();
        for (Long target : targetIds) {
            if (target == null || target <= 0 || target > MAX_SAFE_INTEGER || !unique.add(target)) {
                throw ApiException.validation("targetIds", "INVALID");
            }
        }
        return unique.stream().sorted().toList();
    }

    long authorizeBetaMail(long target) {
        long actor = requireTargetAdmin();
        if (target <= 0 || target > MAX_SAFE_INTEGER)
            throw ApiException.validation("other", "INVALID");
        return actor;
    }

    void checkBetaMail(long actor) {
        checkTargetAdmin(actor);
    }

    private boolean adminTargetingAllowed() {
        return boundary.adminTargetingEnabled();
    }

    private long requireTargetAdmin() {
        long actor = requireAdmin();
        if (!adminTargetingAllowed()) throw forbidden();
        return actor;
    }

    private void checkTargetAdmin(long actor) {
        checkAdmin(actor);
        if (!adminTargetingAllowed()) throw forbidden();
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
     * Existing UI paths keep their defaults only while runtime controls are explicitly disabled. A
     * configured or malformed runtime setting fails closed for every optional path. The wizard has
     * its own effective hint, including its independent startup rollout.
     */
    Map<String, Boolean> exposure(long actor) {
        var result = hiddenPaths();
        try {
            String configured =
                    configuration.getProperty("jausi.experience.controls.enabled", "false");
            boolean full = boundary.fullProductMode();
            if (!full && "false".equals(configured)) return Map.of();
            if ((!full && !"true".equals(configured))
                    || actor <= 0
                    || current.id() != actor
                    || !roles.roles().contains(AppRole.USER)) {
                return Map.copyOf(result);
            }
            for (String key : ExperienceFlagBoundary.PATH_KEYS) {
                if (boundary.enabled(key)) result.put(key, audienceAllows(key, actor));
            }
            if (boundary.enabled(ExperienceFlagBoundary.SHOPPING)
                    && audienceAllows(ExperienceFlagBoundary.SHOPPING, actor)) {
                result.put(ExperienceFlagBoundary.SHOPPING, true);
                if (boundary.enabled(ExperienceFlagBoundary.SHOPPING_GUEST)
                        && audienceAllows(ExperienceFlagBoundary.SHOPPING_GUEST, actor)) {
                    result.put(ExperienceFlagBoundary.SHOPPING_GUEST, true);
                }
                if (boundary.enabled(ExperienceFlagBoundary.HOUSEHOLD)
                        && audienceAllows(ExperienceFlagBoundary.HOUSEHOLD, actor)) {
                    result.put(ExperienceFlagBoundary.HOUSEHOLD, true);
                }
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
            return audienceMatches(key, actor) && current.id() == actor;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    /**
     * Only the shopping module may resolve a guest capability to its persisted owner. This is a
     * rollout check, not an account session or account permission grant.
     */
    boolean delegatedShoppingAllowed(long owner) {
        return owner > 0
                && audienceMatches(ExperienceFlagBoundary.SHOPPING, owner)
                && audienceMatches(ExperienceFlagBoundary.SHOPPING_GUEST, owner);
    }

    boolean delegatedHouseholdAllowed(long owner) {
        return owner > 0
                && audienceMatches(ExperienceFlagBoundary.SHOPPING, owner)
                && audienceMatches(ExperienceFlagBoundary.HOUSEHOLD, owner);
    }

    private boolean audienceMatches(String key, long actor) {
        try {
            if (!boundary.enabled(key)) return false;
            ExperienceFlagStore.Setting setting = effectiveSetting(store.read(key));
            if (setting == null || !key.equals(setting.key())) return false;
            boolean allowed =
                    switch (setting.audience()) {
                        case BETA ->
                                boundary.targetingEnabled()
                                        && store.betaMember(key, actor, setting.revision());
                        case SELECTED ->
                                boundary.targetingEnabled()
                                        && store.selected(key, actor, setting.revision());
                        case NEW ->
                                setting.audience()
                                        .includes(store.createdAt(actor), setting.enabledAt());
                        case NONE, ALL -> setting.audience().includes(null, setting.enabledAt());
                    };
            boolean targeted =
                    setting.audience() == ExperienceAudience.BETA
                            || setting.audience() == ExperienceAudience.SELECTED;
            return allowed && boundary.enabled(key) && (!targeted || boundary.targetingEnabled());
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    /**
     * Seed revision zero has never been changed by an administrator. Do not overwrite an explicit
     * NONE, NEW, BETA or SELECTED choice or write to the audit store for a product default. This is
     * compatible with the existing schema.
     */
    private ExperienceFlagStore.Setting effectiveSetting(ExperienceFlagStore.Setting setting) {
        if (boundary.fullProductMode()
                && setting != null
                && boundary.usesAllByDefault(setting.key())
                && setting.revision() == 0
                && setting.audience() == ExperienceAudience.NONE) {
            return new ExperienceFlagStore.Setting(setting.key(), ExperienceAudience.ALL, 0, null);
        }
        return setting;
    }

    private long requireAdmin() {
        if (!boundary.fullProductMode()
                && !"true".equals(configuration.getProperty("jausi.admin.console.enabled"))) {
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
