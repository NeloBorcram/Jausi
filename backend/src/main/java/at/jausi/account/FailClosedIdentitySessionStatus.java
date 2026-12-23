package at.jausi.account;

import org.springframework.stereotype.Component;

/** No current identity session is trusted without a proven authoritative implementation. */
@Component
final class FailClosedIdentitySessionStatus implements IdentitySessionStatus {
    @Override
    public boolean isActive(LinkedOidcUser user) {
        return false;
    }
}
