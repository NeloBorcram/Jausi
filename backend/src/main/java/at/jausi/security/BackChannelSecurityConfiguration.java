package at.jausi.security;

import at.jausi.web.RequestSizeLimitFilter;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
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

import tools.jackson.databind.json.JsonMapper;

/** The private signed delivery route never uses or refreshes a browser authentication session. */
@Configuration
@ConditionalOnProperty(name = "jausi.identity.backchannel-logout-enabled", havingValue = "true")
class BackChannelSecurityConfiguration {
    @Bean
    @Order(1)
    SecurityFilterChain backChannelSecurityFilterChain(HttpSecurity http, JsonMapper json)
            throws Exception {
        // CSRF exemption is scoped to one exact POST route in an independent stateless chain.
        // https://docs.spring.io/spring-security/reference/7.0/api/java/org/springframework/security/web/servlet/util/matcher/PathPatternRequestMatcher.html
        return http.securityMatcher(
                        PathPatternRequestMatcher.withDefaults()
                                .matcher(HttpMethod.POST, "/api/auth/backchannel-logout"))
                .authorizeHttpRequests(authorize -> authorize.anyRequest().permitAll())
                .securityContext(context ->
                        context.securityContextRepository(new NullSecurityContextRepository()))
                .sessionManagement(
                        session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .addFilterBefore(new RequestSizeLimitFilter(json), CsrfFilter.class)
                .build();
    }
}
