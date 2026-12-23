package at.jausi.account;

import org.springframework.stereotype.Component;

import java.util.Set;

/** No privileged role is enabled without an independently proven authoritative live resolver. */
@Component
final class FailClosedLiveRoleSource implements LiveRoleSource {
    @Override
    public Set<AppRole> currentRoles(LinkedOidcUser user) {
        return Set.of();
    }
}
