package at.jausi.feature;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import org.springframework.core.env.Environment;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class ThemePolicyService {
    private final ThemePolicyRepository repository;
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final Environment configuration;

    ThemePolicyService(
            ThemePolicyRepository repository,
            CurrentAccount current,
            CurrentRoles roles,
            Environment configuration) {
        this.repository = repository;
        this.current = current;
        this.roles = roles;
        this.configuration = configuration;
    }

    record Change(ThemePolicy policy, long actorAccountId, Instant changedAt) {}

    record AdminView(ThemePolicy policy, List<Change> recentChanges) {}

    @Transactional(readOnly = true)
    ThemePolicy read() {
        return stored(false);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    AdminView readAdmin() {
        long actor = requireAdmin();
        var result = view(stored(false));
        checkAdmin(actor);
        return result;
    }

    @Transactional
    AdminView change(ThemePolicy desired) {
        long actor = requireAdmin();
        ThemePolicy before = stored(true);
        if (desired.revision() != before.revision()) {
            throw ApiException.conflict("Theme policy changed; refresh.");
        }
        ThemePolicy after = before;
        if (!Objects.equals(desired.theme(), before.theme())
                || !desired.mode().equals(before.mode())) {
            if (before.revision() == ThemePolicy.MAX_REVISION) {
                throw ApiException.conflict("Theme policy revision limit reached.");
            }
            after = new ThemePolicy(desired.theme(), desired.mode(), before.revision() + 1);
            if (repository.change(after.theme(), after.mode(), before.revision()) != 1
                    || repository.appendChange(after.theme(), after.mode(), after.revision(), actor)
                            != 1) {
                throw new IllegalStateException("Theme policy change not recorded");
            }
        }
        var result = view(after);
        checkAdmin(actor);
        return result;
    }

    private ThemePolicy stored(boolean lock) {
        return (lock ? repository.lock() : repository.findById(true))
                .map(ThemePolicyRow::policy)
                .orElseThrow(() -> new IllegalStateException("Missing theme policy"));
    }

    private AdminView view(ThemePolicy policy) {
        return new AdminView(
                policy,
                repository.recentChanges(PageRequest.of(0, 10)).stream()
                        .map(ThemePolicyChangeRow::change)
                        .toList());
    }

    private long requireAdmin() {
        // Match the existing experience administration activation and verified-role policy.
        if (!"true".equals(configuration.getProperty("jausi.experience.full"))
                && !"true".equals(configuration.getProperty("jausi.admin.console.enabled"))) {
            throw forbidden();
        }
        long actor = current.id();
        if (actor <= 0) {
            throw new AuthenticationCredentialsNotFoundException("Invalid session");
        }
        var effective = roles.roles();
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
                HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }
}
