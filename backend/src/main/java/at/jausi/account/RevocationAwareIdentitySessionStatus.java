package at.jausi.account;

import java.util.Objects;

/** A recorded revocation or unavailable storage vetoes even a live IdP session. */
final class RevocationAwareIdentitySessionStatus implements IdentitySessionStatus {
    private final String issuer;
    private final String clientId;
    private final IdentitySessionStatus delegate;
    private final BackChannelRevocationStore revocations;

    RevocationAwareIdentitySessionStatus(
            String issuer,
            String clientId,
            IdentitySessionStatus delegate,
            BackChannelRevocationStore revocations) {
        this.issuer = Objects.requireNonNull(issuer);
        this.clientId = Objects.requireNonNull(clientId);
        this.delegate = Objects.requireNonNull(delegate);
        this.revocations = Objects.requireNonNull(revocations);
    }

    boolean hasAuthoritativeDelegate() {
        return delegate instanceof KeycloakIdentitySessionStatus;
    }

    @Override
    public boolean isAccountEnabled(Account account) {
        try {
            return account != null
                    && account.isLinked()
                    && issuer.equals(account.getOidcIssuer())
                    && delegate.isAccountEnabled(account);
        } catch (RuntimeException unavailableOrInvalid) {
            return false;
        }
    }

    @Override
    public boolean isActive(LinkedOidcUser user) {
        try {
            var binding = KeycloakIdentitySessionStatus.binding(user, issuer, clientId);
            return binding != null
                    && !revocations.isRevoked(issuer, clientId, binding.sid(), binding.subject())
                    && delegate.isActive(user);
        } catch (RuntimeException unavailableOrInvalid) {
            return false;
        }
    }
}
