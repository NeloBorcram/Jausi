package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import org.junit.jupiter.api.Test;

class ProductionPrivateWriteTest {
    private static final String CLIENT = "11111111-1111-1111-1111-111111111111";

    @Test
    void productionWritesUseOnlyTheApprovedOriginAndForwardedHost() throws Exception {
        var deployment =
                IdentityDeployment.approved(
                                "PRODUCTION", "https://auth.jausi.at/realms/jausi", false, true)
                        .orElseThrow();
        var connection = mock(HttpURLConnection.class);
        when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
        when(connection.getResponseCode()).thenReturn(204);
        var transport =
                new StagingAdminWriteTransport(
                        deployment,
                        StagingAdminTokenSource.Purpose.SUPPORT,
                        CLIENT,
                        (endpoint, proxy) -> {
                            assertThat(endpoint.getHost()).isEqualTo("production-keycloak");
                            return connection;
                        });
        var client = new KeycloakSupportClient(deployment, () -> "synthetic-token", transport);
        client.setEnabled("subject-one", false);
        verify(connection).setRequestProperty("X-Forwarded-Host", "auth.jausi.at");
        verify(connection).setInstanceFollowRedirects(false);
        verify(connection, times(1)).getResponseCode();
        assertThatThrownBy(() ->
                        transport.request(
                                URI.create(
                                        "http://staging-keycloak:8080/admin/realms/jausi/users/subject-one"),
                                "PUT",
                                "Bearer synthetic-token",
                                "{\"enabled\":false}"))
                .isInstanceOf(IllegalStateException.class);
        verify(connection, times(1)).getResponseCode();
    }

    @Test
    void theLegacyConstructorStillRejectsProductionWithoutTheNewDeploymentBoundary() {
        assertThatThrownBy(() ->
                        new KeycloakSupportClient(
                                URI.create("http://production-keycloak:8080"),
                                () -> "synthetic-token",
                                (a, b, c, d) -> 204))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
