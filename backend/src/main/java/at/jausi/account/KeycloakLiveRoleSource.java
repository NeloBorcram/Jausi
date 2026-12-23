package at.jausi.account;

import java.util.Objects;
import java.util.Set;

/** Live role reads never grant a role by themselves; CurrentRoles intersects signed claims. */
final class KeycloakLiveRoleSource implements LiveRoleSource {
    private final IdentitySessionStatus status;
    private final String issuer;
    private final String clientId;
    private final KeycloakSessionClient client;

    KeycloakLiveRoleSource(
            IdentitySessionStatus status,
            String issuer,
            String clientId,
            KeycloakSessionClient client) {
        this.status = Objects.requireNonNull(status);
        this.issuer = Objects.requireNonNull(issuer);
        this.clientId = Objects.requireNonNull(clientId);
        this.client = Objects.requireNonNull(client);
    }

    @Override
    public Set<AppRole> currentRoles(LinkedOidcUser user) {
        try {
            var binding = KeycloakIdentitySessionStatus.binding(user, issuer, clientId);
            if (binding == null || !status.isActive(user)) return Set.of();
            return Set.copyOf(client.clientRoles(binding.subject(), clientId));
        } catch (RuntimeException unavailableOrInvalid) {
            return Set.of();
        }
    }
}
