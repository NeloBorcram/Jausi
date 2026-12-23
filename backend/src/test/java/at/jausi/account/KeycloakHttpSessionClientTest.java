package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class KeycloakHttpSessionClientTest {
    private static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    private static final URI ORIGIN = URI.create("http://keycloak.test:8080");
    private final JsonMapper json = JsonMapper.builder().build();
    private final List<String> paths = new ArrayList<>();

    private KeycloakHttpSessionClient client(KeycloakHttpSessionClient.Transport transport) {
        return new KeycloakHttpSessionClient(
                ORIGIN,
                "auth.example.org",
                "read-only-client",
                "not-a-real-secret",
                "test-client-uuid",
                Clock.fixed(NOW, ZoneOffset.UTC),
                transport);
    }

    @Test
    void exactReadOnlyPathsAndAuthorization() {
        var client =
                client((endpoint, authorization, form) -> {
                    assertThat(endpoint.getHost()).isEqualTo("keycloak.test");
                    paths.add(endpoint.getPath());
                    if (form != null) {
                        assertThat(endpoint.getPath())
                                .isEqualTo("/realms/jausi/protocol/openid-connect/token");
                        assertThat(authorization).startsWith("Basic ");
                        assertThat(form).isEqualTo("grant_type=client_credentials");
                        return json.readTree(
                                "{\"access_token\":\"test-token\",\"token_type\":\"Bearer\"}");
                    }
                    assertThat(authorization).isEqualTo("Bearer test-token");
                    if (endpoint.getPath().endsWith("/sessions")) {
                        return json.readTree(
                                """
                                [{"id":"test-session","userId":"test-subject","clients":{"test-client-uuid":"jausi"},"start":%d,"lastAccess":%d}]
                                """
                                        .formatted(
                                                NOW.minusSeconds(600).toEpochMilli(),
                                                NOW.minusSeconds(1).toEpochMilli()));
                    }
                    return json.readTree("{\"id\":\"test-subject\",\"enabled\":true}");
                });
        assertThat(client.userEnabled("test-subject")).isTrue();
        assertThat(client.clientSessionActive("test-subject", "test-session", "jausi")).isTrue();
        assertThat(paths)
                .contains(
                        "/admin/realms/jausi/users/test-subject",
                        "/admin/realms/jausi/users/test-subject/sessions");
        assertThat(paths)
                .allMatch(p ->
                        p.equals("/realms/jausi/protocol/openid-connect/token")
                                || p.equals("/admin/realms/jausi/users/test-subject")
                                || p.equals("/admin/realms/jausi/users/test-subject/sessions"));
    }

    @Test
    void badAccessTokenCannotAuthorizeAdminRead() {
        for (String invalid :
                List.of(
                        "{\"access_token\":\"\",\"token_type\":\"Bearer\"}",
                        "{\"access_token\":\"test-token\",\"token_type\":\"Basic\"}")) {
            var client =
                    client((endpoint, authorization, form) -> {
                        assertThat(form).isNotNull();
                        return json.readTree(invalid);
                    });
            assertThatThrownBy(() -> client.userEnabled("test-subject"))
                    .isInstanceOf(RuntimeException.class);
        }
    }

    @Test
    void invalidSubjectNeverReachesTransport() {
        var client =
                client((endpoint, authorization, form) -> {
                    throw new AssertionError("Unexpected network request");
                });
        for (String subject : List.of("../other", "a/b", ".", "..", "x\n", "")) {
            assertThatThrownBy(() -> client.userEnabled(subject))
                    .isInstanceOf(RuntimeException.class);
        }
    }
}
