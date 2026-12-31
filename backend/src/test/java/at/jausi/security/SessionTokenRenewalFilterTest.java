package at.jausi.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.CurrentAccount;
import at.jausi.account.LinkedOidcUser;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.OAuth2RefreshToken;

class SessionTokenRenewalFilterTest {
    private static final Instant NOW = Instant.parse("2026-12-31T12:00:00Z");
    private final OAuth2AuthorizedClientRepository clients =
            mock(OAuth2AuthorizedClientRepository.class);
    private final OAuth2AuthorizedClientManager manager = mock(OAuth2AuthorizedClientManager.class);
    private final CurrentAccount accounts = mock(CurrentAccount.class);
    private final SessionTokenRenewalFilter filter =
            new SessionTokenRenewalFilter(
                    clients, manager, accounts, Clock.fixed(NOW, ZoneOffset.UTC));
    private final OAuth2AuthenticationToken authentication = mock(OAuth2AuthenticationToken.class);
    private final OAuth2AuthorizedClient client = mock(OAuth2AuthorizedClient.class);
    private final OAuth2AccessToken access = mock(OAuth2AccessToken.class);
    private final MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/pantry");
    private final MockHttpServletResponse response = new MockHttpServletResponse();

    @BeforeEach
    void prepare() {
        request.getSession();
        request.addHeader("X-Jausi-Interactive", "1");
        when(authentication.isAuthenticated()).thenReturn(true);
        when(authentication.getAuthorizedClientRegistrationId()).thenReturn("keycloak");
        when(authentication.getName()).thenReturn("subject");
        when(authentication.getPrincipal()).thenReturn(mock(LinkedOidcUser.class));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        when(clients.<OAuth2AuthorizedClient>loadAuthorizedClient(
                        "keycloak", authentication, request))
                .thenReturn(client);
        when(client.getPrincipalName()).thenReturn("subject");
        when(client.getAccessToken()).thenReturn(access);
        when(client.getRefreshToken()).thenReturn(mock(OAuth2RefreshToken.class));
        when(access.getExpiresAt()).thenReturn(NOW.plusSeconds(30));
    }

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void renewsOnlyWhenDueAfterLiveAccountCheck() throws Exception {
        filter.doFilter(request, response, new MockFilterChain());
        var order = inOrder(accounts, manager);
        order.verify(accounts).get();
        order.verify(manager).authorize(any());
    }

    @Test
    void idlePollingDoesNotRenew() throws Exception {
        request.removeHeader("X-Jausi-Interactive");
        filter.doFilter(request, response, new MockFilterChain());
        verifyNoInteractions(clients, accounts, manager);
    }

    @Test
    void freshAccessTokenDoesNotNeedExtraLiveCheck() throws Exception {
        when(access.getExpiresAt()).thenReturn(NOW.plusSeconds(180));
        filter.doFilter(request, response, new MockFilterChain());
        verifyNoInteractions(accounts, manager);
    }

    @Test
    void revokedSessionCannotBeRenewed() throws Exception {
        when(accounts.get()).thenThrow(new AuthenticationCredentialsNotFoundException("revoked"));
        filter.doFilter(request, response, new MockFilterChain());
        verifyNoInteractions(manager);
    }

    @Test
    void noSessionCannotBeCreatedByRenewal() throws Exception {
        request.getSession().invalidate();
        filter.doFilter(request, response, new MockFilterChain());
        verifyNoInteractions(clients, accounts, manager);
    }

    @Test
    void mismatchedClientCannotBeRenewed() throws Exception {
        when(client.getPrincipalName()).thenReturn("other");
        filter.doFilter(request, response, new MockFilterChain());
        verifyNoInteractions(accounts, manager);
    }

    @Test
    void parallelRequestWithPreviousJdbcSessionSnapshotCannotRefreshAgain() throws Exception {
        String sid = request.getSession().getId();
        filter.doFilter(request, response, new MockFilterChain());
        var second = new MockHttpServletRequest("GET", "/api/pantry");
        second.setSession(new MockHttpSession(request.getServletContext(), sid));
        second.addHeader("X-Jausi-Interactive", "1");
        when(clients.<OAuth2AuthorizedClient>loadAuthorizedClient(
                        "keycloak", authentication, second))
                .thenReturn(client);
        filter.doFilter(second, new MockHttpServletResponse(), new MockFilterChain());
        verify(manager, times(1)).authorize(any());
    }

    @Test
    void transientFailureLeavesAuthenticationUnchangedAndAvoidsRetryStorm() throws Exception {
        when(manager.authorize(any())).thenThrow(new IllegalStateException("unavailable"));
        filter.doFilter(request, response, new MockFilterChain());
        filter.doFilter(request, response, new MockFilterChain());
        verify(manager, times(1)).authorize(any());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isSameAs(authentication);
    }
}
