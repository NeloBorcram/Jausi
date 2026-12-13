package at.jausi.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.logout.CompositeLogoutHandler;
import org.springframework.security.web.authentication.logout.LogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Component;

/**
 * Login and logout for the JSON endpoints, built from Spring Security parts as described in
 * "Storing the Authentication manually": the AuthenticationManager checks the password, the session
 * id and CSRF token are renewed, and the security context is stored in the session. Source:
 * https://docs.spring.io/spring-security/reference/servlet/authentication/session-management.html#store-authentication-manually
 */
@Component
public class SessionLogin {
    private final SecurityContextHolderStrategy contexts =
            SecurityContextHolder.getContextHolderStrategy();
    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository contextRepository;
    private final SessionAuthenticationStrategy sessionStrategy;
    private final LogoutHandler logoutHandler;

    SessionLogin(
            AuthenticationManager authenticationManager,
            SecurityContextRepository contextRepository,
            CsrfTokenRepository csrfTokens) {
        this.authenticationManager = authenticationManager;
        this.contextRepository = contextRepository;
        this.sessionStrategy =
                new CompositeSessionAuthenticationStrategy(
                        List.of(
                                new ChangeSessionIdAuthenticationStrategy(),
                                new CsrfAuthenticationStrategy(csrfTokens)));
        // A new token instead of none: the web app stays on the page and may log in again right
        // away, without a request that would fetch a token first. Spring's SPA guidance clears the
        // token on logout and loads a new one with the next request; issuing it right away is the
        // same token rotation, only earlier.
        // Source:
        // https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html#csrf-integration-javascript-spa
        LogoutHandler renewCsrfToken =
                (request, response, authentication) ->
                        csrfTokens.saveToken(csrfTokens.generateToken(request), request, response);
        this.logoutHandler =
                new CompositeLogoutHandler(renewCsrfToken, new SecurityContextLogoutHandler());
    }

    /**
     * Logs in with the (already normalized) e-mail and password and starts a session.
     *
     * @throws AuthenticationException if e-mail or password are wrong, without telling which
     */
    public Authentication login(
            String email,
            String password,
            HttpServletRequest request,
            HttpServletResponse response) {
        Authentication authentication =
                authenticationManager.authenticate(
                        UsernamePasswordAuthenticationToken.unauthenticated(email, password));
        sessionStrategy.onAuthentication(authentication, request, response);
        SecurityContext context = contexts.createEmptyContext();
        context.setAuthentication(authentication);
        contexts.setContext(context);
        contextRepository.saveContext(context, request, response);
        return authentication;
    }

    /** Ends the current session, clears the security context and replaces the CSRF token. */
    public void logout(HttpServletRequest request, HttpServletResponse response) {
        logoutHandler.logout(request, response, contexts.getContext().getAuthentication());
    }
}
