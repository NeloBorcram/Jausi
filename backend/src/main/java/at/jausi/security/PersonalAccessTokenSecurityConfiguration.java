package at.jausi.security;

import at.jausi.account.PersonalAccessTokenPolicy;
import at.jausi.account.PersonalAccessTokenService;
import at.jausi.web.ApiError;
import at.jausi.web.RequestSizeLimitFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.NullSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.json.JsonMapper;

@Configuration
class PersonalAccessTokenSecurityConfiguration {
    @Bean
    @Order(4)
    SecurityFilterChain personalAccessTokenChain(
            HttpSecurity http, JsonMapper json, PersonalAccessTokenService tokens)
            throws Exception {
        return http.securityMatcher(
                        request -> {
                            String path =
                                    request.getRequestURI()
                                            .substring(request.getContextPath().length());
                            String authorization = request.getHeader("Authorization");
                            return path.startsWith("/api/")
                                    && (request.getHeader("X-Jausi-PAT") != null
                                            || authorization != null
                                                    && authorization
                                                            .toLowerCase(Locale.ROOT)
                                                            .startsWith("bearer "));
                        })
                .authorizeHttpRequests(authorize -> authorize.anyRequest().authenticated())
                .securityContext(context ->
                        context.securityContextRepository(new NullSecurityContextRepository()))
                .sessionManagement(
                        session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .addFilterBefore(new TokenFilter(tokens, json), CsrfFilter.class)
                .addFilterBefore(new RequestSizeLimitFilter(json), CsrfFilter.class)
                .build();
    }

    static final class TokenFilter extends OncePerRequestFilter {
        private final PersonalAccessTokenService tokens;
        private final JsonMapper json;

        TokenFilter(PersonalAccessTokenService tokens, JsonMapper json) {
            this.tokens = tokens;
            this.json = json;
        }

        @Override
        protected void doFilterInternal(
                HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            List<String> auth = Collections.list(request.getHeaders("Authorization"));
            List<String> alternate = Collections.list(request.getHeaders("X-Jausi-PAT"));
            String secret = null;
            if (auth.size() == 1
                    && alternate.isEmpty()
                    && auth.getFirst().regionMatches(true, 0, "Bearer ", 0, 7))
                secret = auth.getFirst().substring(7);
            else if (auth.isEmpty() && alternate.size() == 1) secret = alternate.getFirst();

            PersonalAccessTokenService.Authorization grant;
            try {
                grant = tokens.authenticate(secret);
            } catch (RuntimeException denied) {
                deny(response, 401, "UNAUTHENTICATED");
                return;
            }
            String required =
                    PersonalAccessTokenPolicy.required(
                            request.getMethod(),
                            request.getRequestURI().substring(request.getContextPath().length()));
            if (required == null || !grant.scopes().contains(required)) {
                deny(response, 403, "FORBIDDEN");
                return;
            }
            var context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(
                            new PersonalAccessTokenService.Principal(grant.accountId()),
                            null,
                            List.of()));
            SecurityContextHolder.setContext(context);
            try {
                response.setHeader("Cache-Control", "no-store");
                chain.doFilter(request, response);
            } finally {
                SecurityContextHolder.clearContext();
            }
        }

        private void deny(HttpServletResponse response, int status, String code)
                throws IOException {
            response.setStatus(status);
            response.setHeader("Cache-Control", "no-store");
            if (status == 401) response.setHeader("WWW-Authenticate", "Bearer");
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            json.writeValue(response.getOutputStream(), ApiError.of(code, null, null));
        }
    }
}
