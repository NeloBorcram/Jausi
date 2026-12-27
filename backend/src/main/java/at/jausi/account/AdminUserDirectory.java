package at.jausi.account;

import at.jausi.web.ApiException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Semaphore;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Bounded support metadata; no inventory, recipes, passwords or identity subjects in the result.
 */
@Service
class AdminUserDirectory {
    private static final long SEARCH_BUDGET = Duration.ofSeconds(5).toNanos();
    private final AccountRepository accounts;
    private final ObjectProvider<KeycloakSessionClient> source;
    private final CurrentRoles actorRoles;
    private final String issuer;
    // Do not allow simultaneous directory searches to fan out identity requests.
    private final Semaphore permit = new Semaphore(1);

    AdminUserDirectory(
            AccountRepository accounts,
            ObjectProvider<KeycloakSessionClient> source,
            CurrentRoles actorRoles,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}")
                    String issuer) {
        this.accounts = accounts;
        this.source = source;
        this.actorRoles = actorRoles;
        this.issuer = issuer;
    }

    Result search(String query, int limit) {
        return search(query, limit, null);
    }

    Result search(String query, int limit, Long after) {
        Set<AppRole> effective = actorRoles.roles();
        boolean owner = effective.contains(AppRole.OWNER);
        if (!owner && !effective.contains(AppRole.ADMIN)) throw denied();
        if ((query == null || after != null) && !owner) throw denied();
        if (after != null && (after < 1 || after > 9_007_199_254_740_991L)) {
            throw ApiException.validation("after", "INVALID");
        }
        if ((query != null && (query.length() < 2 || query.length() > 254))
                || limit < 1
                || limit > 50) {
            throw ApiException.validation("q", "INVALID");
        }
        if (query == null) {
            limit = Math.min(limit, 10);
            query = "";
        }
        if (!permit.tryAcquire()) throw unavailable();
        try {
            var identity = source.getIfAvailable();
            if (identity == null || issuer.isBlank()) throw unavailable();
            long start = System.nanoTime();
            String normalized = Account.normalizeEmail(query);
            var page = PageRequest.of(0, limit + 1);
            var candidates =
                    after == null
                            ? accounts.adminCandidates(issuer, normalized, page)
                            : accounts.adminCandidatesAfter(issuer, normalized, after, page);
            if (candidates.size() > limit + 1) throw unavailable();

            var rows = new ArrayList<User>();
            for (var candidate : candidates.subList(0, Math.min(candidates.size(), limit))) {
                if (System.nanoTime() - start > SEARCH_BUDGET) throw unavailable();
                var current = identity.directoryUser(candidate.subject(), candidate.email());
                // Never mistake an unavailable or malformed role response for an ordinary user.
                if (current == null || current.roles() == null) throw unavailable();
                var targetRoles = java.util.EnumSet.of(AppRole.USER);
                targetRoles.addAll(current.roles());
                if (owner || AdminActionPolicy.moderatorTarget(targetRoles)) {
                    rows.add(
                            new User(
                                    candidate.accountId(),
                                    candidate.email(),
                                    current.enabled(),
                                    targetRoles.stream().sorted().toList()));
                }
            }
            // Revalidate the actor after the target checks. Never return elevated targets using a
            // stale OWNER grant; gaining OWNER mid-request does not widen this result either.
            Set<AppRole> refreshedRoles = actorRoles.roles();
            if (owner
                    ? !refreshedRoles.contains(AppRole.OWNER)
                    : !refreshedRoles.contains(AppRole.OWNER)
                            && !refreshedRoles.contains(AppRole.ADMIN)) {
                throw denied();
            }
            // ADMIN results are potentially incomplete by authorization regardless of match count.
            // Never disclose whether hidden privileged targets exhausted the candidate window.
            return new Result(List.copyOf(rows), !owner || candidates.size() > limit);
        } catch (ApiException expected) {
            throw expected;
        } catch (RuntimeException failed) {
            // Do not surface database query data, private target IDs or IdP responses.
            throw unavailable();
        } finally {
            permit.release();
        }
    }

    private static ApiException denied() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }

    private static ApiException unavailable() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "INTERNAL",
                "User directory unavailable.",
                List.of());
    }

    record Result(List<User> users, boolean truncated) {}

    record User(long accountId, String email, boolean enabled, List<AppRole> roles) {}
}
