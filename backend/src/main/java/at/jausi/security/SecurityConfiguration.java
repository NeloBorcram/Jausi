package at.jausi.security;

import at.jausi.account.CurrentAccount;
import at.jausi.account.IdentityUserService;
import at.jausi.web.ApiError;
import at.jausi.web.RequestSizeLimitFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Clock;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.CookieSerializer.CookieValue;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.json.JsonMapper;

/**
 * API requests need a session except explicitly public endpoints. Swagger has a separate access
 * policy in its controller; ordinary static content and web app routes remain public. API errors
 * use the contract's JSON format. The optional identity profile adds browser redirects for OIDC.
 */
@Configuration
class SecurityConfiguration {
    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            JsonMapper json,
            CsrfTokenRepository csrfTokens,
            SecurityContextRepository contextRepository,
            CookieSerializer sessionCookie,
            @Value("${jausi.identity.enabled:false}") boolean identityEnabled,
            ObjectProvider<ClientRegistrationRepository> clients,
            ObjectProvider<IdentityUserService> identityUsers,
            ObjectProvider<OAuth2AuthorizedClientRepository> authorizedClients,
            ObjectProvider<OAuth2AuthorizedClientManager> authorizedClientManager,
            ObjectProvider<CurrentAccount> accounts,
            Clock clock)
            throws Exception {
        if (identityEnabled) {
            DefaultOAuth2AuthorizationRequestResolver resolver =
                    new DefaultOAuth2AuthorizationRequestResolver(
                            clients.getObject(), "/oauth2/authorization");
            resolver.setAuthorizationRequestCustomizer(builder -> {
                OAuth2AuthorizationRequestCustomizers.withPkce().accept(builder);
                builder.additionalParameters(parameters -> {
                    parameters.put("prompt", "login");
                    parameters.put("max_age", 0);
                });
            });
            http.oauth2Login(login ->
                    login.loginPage("/login")
                            .authorizedClientRepository(authorizedClients.getObject())
                            .authorizationEndpoint(
                                    endpoint -> endpoint.authorizationRequestResolver(resolver))
                            .userInfoEndpoint(
                                    endpoint -> endpoint.oidcUserService(identityUsers.getObject()))
                            .successHandler((request, response, authentication) ->
                                    response.sendRedirect(
                                            at.jausi.account.AccountDeletionReauthentication
                                                    .successPath(request.getSession(false))))
                            .failureHandler((request, response, exception) -> {
                                if (request.getSession(false) != null)
                                    request.getSession(false).invalidate();
                                response.sendRedirect("/login?identityError=1");
                            }));
            http.addFilterAfter(
                    new SessionTokenRenewalFilter(
                            authorizedClients.getObject(),
                            authorizedClientManager.getObject(),
                            accounts.getObject(),
                            clock),
                    AuthorizationFilter.class);
        }
        return http.authorizeHttpRequests(authorize ->
                        authorize
                                .requestMatchers(
                                        HttpMethod.GET, "/api/auth/options", "/api/theme-policy")
                                .permitAll()
                                .requestMatchers(HttpMethod.POST, "/api/account", "/api/session")
                                .permitAll()
                                // Swagger serves a strict allowlist through its own access policy.
                                // Prevent Spring Boot's generic WebJar handler bypassing that
                                // policy.
                                .requestMatchers("/webjars", "/webjars/**")
                                .denyAll()
                                .requestMatchers("/api/**")
                                .authenticated()
                                .anyRequest()
                                .permitAll())
                // SPA pattern: cookie XSRF-TOKEN readable by the web app, sent back in
                // X-XSRF-TOKEN.
                // Source:
                // https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html#csrf-integration-javascript-spa
                .csrf(csrf -> csrf.spa().csrfTokenRepository(csrfTokens))
                // Before the CSRF check, which may read the body; the security headers still apply.
                .addFilterBefore(new RequestSizeLimitFilter(json), CsrfFilter.class)
                .addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class)
                .addFilterAfter(
                        new SessionCookieRefreshFilter(sessionCookie), AuthorizationFilter.class)
                .securityContext(context -> context.securityContextRepository(contextRepository))
                .requestCache(cache -> cache.disable())
                .logout(logout -> logout.disable())
                .exceptionHandling(errors ->
                        errors.authenticationEntryPoint((request, response, exception) ->
                                        writeError(
                                                json,
                                                response,
                                                HttpStatus.UNAUTHORIZED,
                                                "UNAUTHENTICATED"))
                                .accessDeniedHandler((request, response, exception) ->
                                        writeError(
                                                json, response, HttpStatus.FORBIDDEN, "FORBIDDEN")))
                .headers(headers ->
                        headers.contentSecurityPolicy(csp ->
                                csp.policyDirectives(
                                        "default-src 'self'; img-src 'self' data:; style-src"
                                                + " 'self'; script-src 'self'; connect-src 'self';"
                                                + " frame-ancestors 'none'; base-uri 'self'")))
                .build();
    }

    @Bean
    CsrfTokenRepository csrfTokenRepository() {
        return CookieCsrfTokenRepository.withHttpOnlyFalse();
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(
            UserDetailsService users, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(passwordEncoder);
        return new ProviderManager(provider);
    }

    private static void writeError(
            JsonMapper json, HttpServletResponse response, HttpStatus status, String code)
            throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        json.writeValue(response.getOutputStream(), ApiError.of(code, null, null));
    }

    /**
     * Loads the deferred CSRF token on every request so that the XSRF-TOKEN cookie is always set.
     */
    private static final class CsrfCookieFilter extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(
                HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            CsrfToken token = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
            if (token != null) {
                token.getToken();
            }
            chain.doFilter(request, response);
        }
    }

    /**
     * Spring Session sends the session cookie only when the session id is new. This sends it again
     * with every authenticated API request, so that its Max-Age counts from the last use like the
     * server timeout. It runs before the controller: a logout or login later in the same request
     * adds its own cookie after this one, and the browser keeps the last one.
     */
    private static final class SessionCookieRefreshFilter extends OncePerRequestFilter {
        private final CookieSerializer sessionCookie;

        SessionCookieRefreshFilter(CookieSerializer sessionCookie) {
            this.sessionCookie = sessionCookie;
        }

        @Override
        protected boolean shouldNotFilter(HttpServletRequest request) {
            // Static files must not extend the session.
            return !request.getRequestURI().startsWith(request.getContextPath() + "/api/");
        }

        @Override
        protected void doFilterInternal(
                HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            // No session or no principal: expired and unknown ids get no cookie.
            HttpSession session = request.getSession(false);
            if (session != null && request.getUserPrincipal() != null) {
                sessionCookie.writeCookieValue(new CookieValue(request, response, session.getId()));
            }
            chain.doFilter(request, response);
        }
    }
}
