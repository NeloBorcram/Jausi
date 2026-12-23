package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class KeycloakHttpRoleClientTest {
    @Test
    void usesOnlyExactPrivateClientRoleMappingEndpoint() {
        var json = JsonMapper.builder().build();
        var client =
                new KeycloakHttpSessionClient(
                        URI.create("http://keycloak.test:8080"),
                        "auth.example.org",
                        "read-only-client",
                        "not-a-real-secret",
                        "test-client-uuid",
                        Clock.fixed(Instant.parse("2026-01-01T10:00:00Z"), ZoneOffset.UTC),
                        (endpoint, authorization, form) -> {
                            assertThat(endpoint.getHost()).isEqualTo("keycloak.test");
                            if (form != null) {
                                assertThat(endpoint.getPath())
                                        .isEqualTo("/realms/jausi/protocol/openid-connect/token");
                                return json.readTree(
                                        "{\"access_token\":\"test-token\",\"token_type\":\"Bearer\"}");
                            }
                            assertThat(authorization).isEqualTo("Bearer test-token");
                            assertThat(endpoint.getPath())
                                    .isEqualTo(
                                            "/admin/realms/jausi/users/test-subject/role-mappings/clients/test-client-uuid/composite");
                            return json.readTree(
                                    """
                                    [{"name":"DEV","clientRole":true,"containerId":"test-client-uuid"}]
                                    """);
                        });
        assertThat(client.clientRoles("test-subject", "jausi")).containsExactly(AppRole.DEV);
    }
}
