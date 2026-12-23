package at.jausi.account;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.time.Clock;

/** Explicitly opted-in deployment, never expose Keycloak Admin API publicly. */
@Configuration
@ConditionalOnProperty(name = "jausi.identity.live-session-source-enabled", havingValue = "true")
class KeycloakSessionConfiguration {
    @Bean
    KeycloakSessionClient keycloakSessionClient(
            @Value("${jausi.identity.enabled:false}") boolean identityEnabled,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-id:}")
                    String clientId,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-secret:}")
                    String applicationSecret,
            @Value("${jausi.identity.session-client-id:}") String serviceClientId,
            @Value("${jausi.identity.session-client-secret:}") String serviceSecret,
            @Value("${jausi.identity.application-client-uuid:}") String applicationClientUuid,
            Clock clock,
            JsonMapper json) {
        if (!identityEnabled
                || !"jausi".equals(clientId)
                || clientId.equals(serviceClientId)
                || applicationSecret.isBlank()
                || serviceSecret.equals(applicationSecret)) {
            throw new IllegalStateException("Invalid live identity configuration");
        }
        // Never allow secrets to follow an arbitrary issuer, host, or user-claimed endpoint.
        URI origin =
                switch (issuer) {
                    case "https://auth-staging.jausi.at/realms/jausi" ->
                            URI.create("http://staging-keycloak:8080");
                    case "https://auth.jausi.at/realms/jausi" ->
                            URI.create("http://production-keycloak:8080");
                    default -> throw new IllegalStateException("Unapproved identity issuer");
                };
        String issuerHost = URI.create(issuer).getHost();
        return new KeycloakHttpSessionClient(
                origin,
                issuerHost,
                serviceClientId,
                serviceSecret,
                applicationClientUuid,
                clock,
                new PrivateKeycloakTransport(origin, issuerHost, json));
    }

    @Bean
    IdentitySessionStatus liveIdentitySessionStatus(
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-id:}")
                    String clientId,
            KeycloakSessionClient client,
            ObjectProvider<BackChannelRevocationStore> revocations) {
        var live = new KeycloakIdentitySessionStatus(issuer, clientId, client);
        var store = revocations.getIfAvailable();
        return store == null
                ? live
                : new RevocationAwareIdentitySessionStatus(issuer, clientId, live, store);
    }
}
