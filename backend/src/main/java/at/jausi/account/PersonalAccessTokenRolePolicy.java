package at.jausi.account;

import at.jausi.web.ApiException;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/** Installation policy. A grant must still intersect this policy on every request. */
@Service
class PersonalAccessTokenRolePolicy {
    private static final Set<AppRole> SUPPORTED =
            Set.of(AppRole.USER, AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR);
    private static final long MAX_REVISION = 9_007_199_254_740_991L;
    private final PersonalAccessTokenRolePolicyRepository repository;

    PersonalAccessTokenRolePolicy(PersonalAccessTokenRolePolicyRepository repository) {
        this.repository = repository;
    }

    record View(List<AppRole> roles, long revision) {}

    View read() {
        var row = repository.read();
        if (row == null) throw new IllegalStateException("Missing PAT role policy");
        return new View(
                decode(row.getEnabledRoles()).stream().sorted().toList(), row.getRevision());
    }

    Set<AppRole> allowed() {
        return Set.copyOf(read().roles());
    }

    View change(List<AppRole> desired, long revision) {
        if (desired == null
                || revision < 0
                || revision >= MAX_REVISION
                || desired.stream().anyMatch(role -> role == null || !SUPPORTED.contains(role))
                || desired.stream().distinct().count() != desired.size())
            throw ApiException.validation("other", "INVALID");
        int changed = repository.change(encode(Set.copyOf(desired)), revision);
        if (changed != 1) throw ApiException.conflict("PAT role policy changed; reload.");
        return read();
    }

    static String encode(Set<AppRole> roles) {
        if (!SUPPORTED.containsAll(roles)) throw new IllegalArgumentException("Invalid PAT roles");
        return roles.stream().sorted().map(AppRole::name).collect(Collectors.joining(","));
    }

    static Set<AppRole> decode(String value) {
        if (value.isEmpty()) return Set.of();
        Set<AppRole> roles =
                Arrays.stream(value.split(",", -1))
                        .map(AppRole::valueOf)
                        .collect(Collectors.toUnmodifiableSet());
        if (!SUPPORTED.containsAll(roles)) throw new IllegalArgumentException("Invalid PAT roles");
        return roles;
    }
}
