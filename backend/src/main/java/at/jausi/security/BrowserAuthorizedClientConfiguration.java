package at.jausi.security;

import java.time.Clock;
import java.time.Duration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientProviderBuilder;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;

/**
 * Keep refresh credentials server-side, bound to this browser's session, not a principal-wide map.
 */
@Configuration
@ConditionalOnProperty(name = "jausi.identity.enabled", havingValue = "true")
class BrowserAuthorizedClientConfiguration {
    @Bean
    OAuth2AuthorizedClientRepository browserAuthorizedClients() {
        return new HttpSessionOAuth2AuthorizedClientRepository();
    }

    @Bean
    OAuth2AuthorizedClientManager browserAuthorizedClientManager(
            ClientRegistrationRepository registrations,
            OAuth2AuthorizedClientRepository browserAuthorizedClients,
            Clock clock) {
        var manager =
                new DefaultOAuth2AuthorizedClientManager(registrations, browserAuthorizedClients);
        manager.setAuthorizedClientProvider(
                OAuth2AuthorizedClientProviderBuilder.builder()
                        .refreshToken(refresh ->
                                refresh.clock(clock)
                                        .clockSkew(
                                                Duration.ofSeconds(
                                                        SessionTokenRenewalFilter.SKEW_SECONDS)))
                        .build());
        return manager;
    }
}
