package at.jausi.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reads only client-scoped role claims from the validated ID token. */
@Component
class IdentityRoleMapper {
    private final String issuer;
    private final String clientId;

    IdentityRoleMapper(
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-id:}")
                    String clientId) {
        this.issuer = issuer;
        this.clientId = clientId;
    }

    Set<AppRole> roles(OidcUser user) {
        Set<AppRole> basic = Set.of(AppRole.USER);
        if (issuer.isBlank() || clientId.isBlank()) return basic;
        try {
            OidcIdToken token = user.getIdToken();
            if (token.getIssuer() == null || !issuer.equals(token.getIssuer().toString()))
                return basic;
            List<String> audience = token.getAudience();
            if (audience == null || !audience.contains(clientId)) return basic;
            Object resources = token.getClaims().get("resource_access");
            if (!(resources instanceof Map<?, ?> resourceMap)
                    || !(resourceMap.get(clientId) instanceof Map<?, ?> client)
                    || !(client.get("roles") instanceof Collection<?> asserted)
                    || !asserted.stream().allMatch(String.class::isInstance)) {
                return basic;
            }
            Set<AppRole> roles = EnumSet.of(AppRole.USER);
            for (AppRole role : AppRole.values()) {
                if (asserted.contains(role.name())) roles.add(role);
            }
            return Set.copyOf(roles);
        } catch (RuntimeException invalidClaim) {
            return basic;
        }
    }
}
