package at.jausi.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.web.client.RestTemplate;

import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;

/** An explicit staging-only opt-in; the callback cannot run without strict live session checks. */
@Configuration
@ConditionalOnProperty(name = "jausi.identity.backchannel-logout-enabled", havingValue = "true")
class BackChannelLogoutConfiguration {
    @Bean
    BackChannelRevocationStore backChannelRevocationStore(
            BackChannelRevocationRepository repository) {
        return new BackChannelRevocationStore(repository);
    }

    @Bean
    BackChannelLogoutTokenVerifier backChannelLogoutTokenVerifier(
            @Value("${jausi.identity.enabled:false}") boolean identityEnabled,
            @Value("${jausi.identity.live-session-source-enabled:false}") boolean liveEnabled,
            @Value(
                            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
                    boolean strictEnabled,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-id:}")
                    String clientId,
            Clock clock) {
        if (!identityEnabled
                || !liveEnabled
                || !strictEnabled
                || !"https://auth-staging.jausi.at/realms/jausi".equals(issuer)
                || !"jausi".equals(clientId)) {
            throw new IllegalStateException("Backchannel logout requires strict staging identity");
        }

        // Pin keys to the configured HTTPS realm; never follow a key URI supplied by a token.
        // https://docs.spring.io/spring-security/reference/7.0/api/java/org/springframework/security/oauth2/jwt/NimbusJwtDecoder.JwkSetUriJwtDecoderBuilder.html
        var http =
                HttpClient.newBuilder()
                        .followRedirects(HttpClient.Redirect.NEVER)
                        .connectTimeout(Duration.ofSeconds(2))
                        .build();
        var factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(3));
        var decoder =
                NimbusJwtDecoder.withJwkSetUri(issuer + "/protocol/openid-connect/certs")
                        .jwsAlgorithm(SignatureAlgorithm.RS256)
                        .validateType(false)
                        .restOperations(new RestTemplate(factory))
                        .build();
        var timestamps = new JwtTimestampValidator();
        timestamps.setClock(clock);
        decoder.setJwtValidator(timestamps);
        return new BackChannelLogoutTokenVerifier(decoder, issuer, clientId, clock);
    }
}
