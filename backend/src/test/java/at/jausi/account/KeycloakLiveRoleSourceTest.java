package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;

class KeycloakLiveRoleSourceTest {
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String CLIENT = "jausi";
    private final IdentitySessionStatus status = mock(IdentitySessionStatus.class);
    private final KeycloakSessionClient client = mock(KeycloakSessionClient.class);
    private final KeycloakLiveRoleSource source =
            new KeycloakLiveRoleSource(status, ISSUER, CLIENT, client);

    private LinkedOidcUser principal(String issuer, String audience) {
        var principal = mock(LinkedOidcUser.class);
        when(principal.getIdToken())
                .thenReturn(
                        new OidcIdToken(
                                "test-token",
                                Instant.now().minusSeconds(1),
                                Instant.now().plusSeconds(120),
                                Map.of(
                                        "iss",
                                        issuer,
                                        "sub",
                                        "test-subject",
                                        "aud",
                                        List.of(audience),
                                        "sid",
                                        "test-sid")));
        return principal;
    }

    @Test
    void currentRolesMustBeConfirmedOnEachRequestAndNeverCached() {
        var user = principal(ISSUER, CLIENT);
        when(status.isActive(user)).thenReturn(true, true, false);
        when(client.clientRoles("test-subject", CLIENT))
                .thenReturn(Set.of(AppRole.ADMIN), Set.of());
        assertThat(source.currentRoles(user)).containsExactly(AppRole.ADMIN);
        assertThat(source.currentRoles(user)).isEmpty();
        assertThat(source.currentRoles(user)).isEmpty();
    }

    @Test
    void wrongIssuerAndAudienceNeverReachRoleSource() {
        for (var user :
                List.of(
                        principal("https://wrong.example.org", CLIENT),
                        principal(ISSUER, "wrong"))) {
            when(status.isActive(user)).thenReturn(true);
            assertThat(source.currentRoles(user)).isEmpty();
        }
        verifyNoInteractions(client);
    }

    @Test
    void providerFailureAndInactiveSessionDenyRoles() {
        var user = principal(ISSUER, CLIENT);
        when(status.isActive(user)).thenReturn(false, true);
        when(client.clientRoles("test-subject", CLIENT))
                .thenThrow(new IllegalStateException("outage"));
        assertThat(source.currentRoles(user)).isEmpty();
        assertThat(source.currentRoles(user)).isEmpty();
    }
}
