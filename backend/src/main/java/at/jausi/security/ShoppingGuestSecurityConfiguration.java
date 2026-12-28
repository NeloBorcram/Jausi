package at.jausi.security;

import at.jausi.web.RequestSizeLimitFilter;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.NullSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;

import tools.jackson.databind.json.JsonMapper;

/**
 * An explicit capability header, not a cookie: only these capability routes never use a browser
 * session.
 */
@Configuration
class ShoppingGuestSecurityConfiguration {
    @Bean
    @Order(2)
    SecurityFilterChain shoppingGuestSecurityFilterChain(HttpSecurity http, JsonMapper json)
            throws Exception {
        var paths = PathPatternRequestMatcher.withDefaults();
        return http.securityMatcher(
                        new OrRequestMatcher(
                                paths.matcher(HttpMethod.GET, "/api/shared-shopping"),
                                paths.matcher(HttpMethod.GET, "/api/shopping-invitations/preview"),
                                paths.matcher(HttpMethod.GET, "/api/household/invitation/preview"),
                                paths.matcher(
                                        HttpMethod.PATCH, "/api/shared-shopping/items/{itemId}")))
                .authorizeHttpRequests(authorize -> authorize.anyRequest().permitAll())
                .securityContext(context ->
                        context.securityContextRepository(new NullSecurityContextRepository()))
                .sessionManagement(
                        session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                // No ambient session credential; each action verifies the explicit guest secret.
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .addFilterBefore(new RequestSizeLimitFilter(json), CsrfFilter.class)
                .build();
    }
}
