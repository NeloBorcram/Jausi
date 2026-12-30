package at.jausi.security;

import at.jausi.account.RecipeOAuthSettings;
import at.jausi.web.ApiError;
import at.jausi.web.RequestSizeLimitFilter;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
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
 * A separate explicit bearer-only boundary; no browser cookies, ambient authentication or CSRF
 * exemption elsewhere.
 */
@Configuration
class RecipeIntegrationSecurityConfiguration {
    @Bean
    @Order(3)
    SecurityFilterChain recipeIntegrationSecurityFilterChain(
            HttpSecurity http, JsonMapper json, RecipeOAuthSettings oauth) throws Exception {
        var path = PathPatternRequestMatcher.withDefaults();
        return http.securityMatcher(
                        new OrRequestMatcher(
                                path.matcher("/api/v1/external/**"),
                                path.matcher("/oauth/token"),
                                path.matcher("/oauth/revoke"),
                                path.matcher(RecipeOAuthSettings.AUTHORIZATION_SERVER),
                                path.matcher(RecipeOAuthSettings.METADATA),
                                path.matcher(
                                        RecipeOAuthSettings.METADATA + RecipeOAuthSettings.MCP)))
                .authorizeHttpRequests(authorize ->
                        authorize
                                .requestMatchers(
                                        HttpMethod.GET,
                                        "/api/v1/external/ingredients",
                                        "/api/v1/external/recipes",
                                        "/api/v1/external/mcp",
                                        RecipeOAuthSettings.AUTHORIZATION_SERVER,
                                        RecipeOAuthSettings.METADATA,
                                        RecipeOAuthSettings.METADATA + RecipeOAuthSettings.MCP)
                                .permitAll()
                                .requestMatchers(
                                        HttpMethod.POST,
                                        "/api/v1/external/recipe-imports",
                                        "/api/v1/external/recipe-imports/preview",
                                        "/api/v1/external/catalog/drafts",
                                        "/api/v1/external/mcp",
                                        "/oauth/token",
                                        "/oauth/revoke")
                                .permitAll()
                                .anyRequest()
                                .denyAll())
                .exceptionHandling(errors ->
                        errors.authenticationEntryPoint(
                                        (request, response, denied) -> {
                                            response.setStatus(401);
                                            response.setHeader(
                                                    "WWW-Authenticate",
                                                    RecipeOAuthSettings.MCP.equals(
                                                                    request.getServletPath())
                                                            ? oauth.challenge()
                                                            : "Bearer");
                                            response.setHeader("Cache-Control", "no-store");
                                            response.setContentType(
                                                    MediaType.APPLICATION_JSON_VALUE);
                                            json.writeValue(
                                                    response.getOutputStream(),
                                                    ApiError.of("UNAUTHENTICATED", null, null));
                                        })
                                .accessDeniedHandler((request, response, denied) -> {
                                    response.setStatus(403);
                                    response.setHeader("Cache-Control", "no-store");
                                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                                    json.writeValue(
                                            response.getOutputStream(),
                                            ApiError.of("FORBIDDEN", null, null));
                                }))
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
