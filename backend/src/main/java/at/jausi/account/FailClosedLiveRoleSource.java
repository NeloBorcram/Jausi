package at.jausi.account;

import java.util.Set;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** No privileged role is enabled without an independently proven authoritative live resolver. */
@Component
@ConditionalOnProperty(
        name = "jausi.identity.live-role-source-enabled",
        havingValue = "false",
        matchIfMissing = true)
final class FailClosedLiveRoleSource implements LiveRoleSource {
    @Override
    public Set<AppRole> currentRoles(LinkedOidcUser user) {
        return Set.of();
    }
}
