package at.jausi.account;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** No current identity session is trusted without a proven authoritative implementation. */
@Component
@ConditionalOnProperty(
        name = "jausi.identity.live-session-source-enabled",
        havingValue = "false",
        matchIfMissing = true)
final class FailClosedIdentitySessionStatus implements IdentitySessionStatus {
    @Override
    public boolean isActive(LinkedOidcUser user) {
        return false;
    }
}
