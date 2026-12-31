package at.jausi.security;

import at.jausi.account.CurrentAccount;
import at.jausi.account.LinkedOidcUser;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.client.OAuth2AuthorizeRequest;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.web.filter.OncePerRequestFilter;

/** Renew the existing OIDC client on application activity, not with a background keepalive. */
final class SessionTokenRenewalFilter extends OncePerRequestFilter {
    static final long SKEW_SECONDS = 60;
    private static final int MAX_ATTEMPTS = 2048;
    private final OAuth2AuthorizedClientRepository clients;
    private final OAuth2AuthorizedClientManager manager;
    private final CurrentAccount accounts;
    private final Clock clock;
    private final ReentrantLock[] locks = new ReentrantLock[64];
    private final Map<String, Instant> attempts = new LinkedHashMap<>();

    SessionTokenRenewalFilter(
            OAuth2AuthorizedClientRepository clients,
            OAuth2AuthorizedClientManager manager,
            CurrentAccount accounts,
            Clock clock) {
        this.clients = clients;
        this.manager = manager;
        this.accounts = accounts;
        this.clock = clock;
        for (int i = 0; i < locks.length; i++) locks[i] = new ReentrantLock();
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return !"1".equals(request.getHeader("X-Jausi-Interactive"))
                || !"GET".equals(request.getMethod())
                || !path.startsWith("/api/")
                || path.equals("/api/theme-policy")
                || path.equals("/api/auth/options");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var principal = SecurityContextHolder.getContext().getAuthentication();
        HttpSession session = request.getSession(false);
        if (session != null
                && principal instanceof OAuth2AuthenticationToken authentication
                && authentication.isAuthenticated()
                && authentication.getPrincipal() instanceof LinkedOidcUser
                && "keycloak".equals(authentication.getAuthorizedClientRegistrationId())) {
            ReentrantLock lock = locks[Math.floorMod(session.getId().hashCode(), locks.length)];
            if (lock.tryLock()) {
                try {
                    renew(session, authentication, request, response);
                } finally {
                    lock.unlock();
                }
            }
        }
        // Every endpoint keeps its original current-account and role checks. Refresh never
        // changes the SecurityContext, replaces MFA/ID claims or creates a new login.
        chain.doFilter(request, response);
    }

    private void renew(
            HttpSession session,
            OAuth2AuthenticationToken authentication,
            HttpServletRequest request,
            HttpServletResponse response) {
        Instant now = clock.instant();
        try {
            OAuth2AuthorizedClient client =
                    clients.loadAuthorizedClient("keycloak", authentication, request);
            if (client == null
                    || !authentication.getName().equals(client.getPrincipalName())
                    || client.getRefreshToken() == null
                    || client.getAccessToken().getExpiresAt() == null
                    || client.getAccessToken()
                            .getExpiresAt()
                            .isAfter(now.plusSeconds(SKEW_SECONDS))) {
                return;
            }
            // A parallel request may have loaded the previous JDBC session snapshot even after
            // the first refresh completed. Do not retry a possibly rotated refresh credential.
            if (!reserveAttempt(session.getId(), now)) return;
            // An expired/disabled/revoked or unconfirmed account must never renew.
            accounts.get();
            manager.authorize(
                    OAuth2AuthorizeRequest.withClientRegistrationId("keycloak")
                            .principal(authentication)
                            .attribute(HttpServletRequest.class.getName(), request)
                            .attribute(HttpServletResponse.class.getName(), response)
                            .build());
        } catch (RuntimeException unavailableOrRevoked) {
            // The framework discards invalid_grant clients. The attempt window also bounds
            // transient failures; subsequent requests still require authoritative validation.
        }
    }

    private synchronized boolean reserveAttempt(String sessionId, Instant now) {
        attempts.values().removeIf(until -> !until.isAfter(now));
        if (attempts.containsKey(sessionId) || attempts.size() >= MAX_ATTEMPTS) return false;
        attempts.put(sessionId, now.plusSeconds(30));
        return true;
    }
}
