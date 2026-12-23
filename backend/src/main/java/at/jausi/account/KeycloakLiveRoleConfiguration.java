package at.jausi.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConditionalOnProperty(name = "jausi.identity.live-role-source-enabled", havingValue = "true")
class KeycloakLiveRoleConfiguration {
    @Bean
    LiveRoleSource liveRoleSource(
            @Value(
                            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
                    boolean strictSessionValidation,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-id:}")
                    String clientId,
            IdentitySessionStatus status,
            KeycloakSessionClient client) {
        if (!strictSessionValidation
                || !(status instanceof KeycloakIdentitySessionStatus
                        || (status instanceof RevocationAwareIdentitySessionStatus revocationAware
                                && revocationAware.hasAuthoritativeDelegate()))
                || !("https://auth.jausi.at/realms/jausi".equals(issuer)
                        || "https://auth-staging.jausi.at/realms/jausi".equals(issuer))
                || !"jausi".equals(clientId)) {
            throw new IllegalStateException(
                    "Live role source requires strict authoritative session validation");
        }
        return new KeycloakLiveRoleSource(status, issuer, clientId, client);
    }
}
