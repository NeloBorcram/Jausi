package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;

class KeycloakIdentitySessionStatusTest {
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String CLIENT = "jausi";
    private static final String SUB = "subject-a";
    private static final String SID = "session-a";
    private final KeycloakSessionClient client = mock(KeycloakSessionClient.class);
    private final KeycloakIdentitySessionStatus status =
            new KeycloakIdentitySessionStatus(ISSUER, CLIENT, client);

    private LinkedOidcUser user(Map<String, Object> changes) {
        Map<String, Object> claims =
                new HashMap<>(
                        Map.of("iss", ISSUER, "sub", SUB, "aud", List.of(CLIENT), "sid", SID));
        changes.forEach((name, value) -> {
            if (value == null) claims.remove(name);
            else claims.put(name, value);
        });
        var user = mock(LinkedOidcUser.class);
        when(user.getIdToken())
                .thenReturn(
                        new OidcIdToken(
                                "test-token",
                                Instant.now().minusSeconds(10),
                                Instant.now().plusSeconds(120),
                                claims));
        return user;
    }

    @Test
    void confirmsExactUserAndClientSessionEveryTime() {
        when(client.userEnabled(SUB)).thenReturn(true);
        when(client.clientSessionActive(SUB, SID, CLIENT)).thenReturn(true, false);
        var user = user(Map.of());
        assertThat(status.isActive(user)).isTrue();
        assertThat(status.isActive(user)).isFalse();
    }

    @Test
    void disabledUserNeverAuthorizes() {
        when(client.userEnabled(SUB)).thenReturn(false);
        when(client.clientSessionActive(SUB, SID, CLIENT)).thenReturn(true);
        assertThat(status.isActive(user(Map.of()))).isFalse();
    }

    @Test
    void providerErrorsFailClosed() {
        when(client.userEnabled(SUB)).thenThrow(new IllegalStateException("test outage"));
        assertThat(status.isActive(user(Map.of()))).isFalse();
    }

    @Test
    void rejectsWrongIssuerAudienceAndInvalidSubjectOrSidWithoutNetwork() {
        for (var claims :
                List.<Map<String, Object>>of(
                        Map.of("iss", "https://wrong.example.org"),
                        Map.of("aud", List.of("other")),
                        Map.of("sub", " "),
                        Map.of("sub", "x".repeat(256)),
                        Map.of("sid", ""),
                        Map.of("sid", 123),
                        Map.of("sid", "x\n"))) {
            assertThat(status.isActive(user(claims))).isFalse();
        }
        var missing = new HashMap<String, Object>();
        missing.put("sid", null);
        assertThat(status.isActive(user(missing))).isFalse();
        verifyNoInteractions(client);
    }
}
