package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.net.URI;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class StagingAdminReadTokenSourceTest {
    private final KeycloakHttpSessionClient.Transport transport =
            mock(KeycloakHttpSessionClient.Transport.class);

    @Test
    void obtainsFreshReadOnlyTokensFromThePinnedEndpointWithoutCaching() {
        when(transport.request(any(), any(), any()))
                .thenReturn(
                        JsonMapper.builder()
                                .build()
                                .readTree(
                                        "{\"token_type\":\"Bearer\",\"access_token\":\"synthetic-token\",\"expires_in\":30}"));
        var source =
                new StagingAdminReadTokenSource(
                        "jausi-session-reader", "synthetic-read", transport);
        assertThat(source.get()).isEqualTo("synthetic-token");
        assertThat(source.get()).isEqualTo("synthetic-token");
        verify(transport, times(2))
                .request(
                        eq(
                                URI.create(
                                        "http://staging-keycloak:8080/realms/jausi/protocol/openid-connect/token")),
                        any(),
                        eq("grant_type=client_credentials"));
    }

    @Test
    void missingOrInvalidTokenMetadataAndProviderErrorsStayGeneric() {
        var source =
                new StagingAdminReadTokenSource(
                        "jausi-session-reader", "synthetic-read", transport);
        for (String body :
                new String[] {
                    "{}",
                    "{\"token_type\":\"Basic\",\"access_token\":\"synthetic-token\",\"expires_in\":30}",
                    "{\"token_type\":\"Bearer\",\"access_token\":\"synthetic-token\",\"expires_in\":0}",
                    "{\"token_type\":\"Bearer\",\"access_token\":\"invalid token\",\"expires_in\":30}"
                }) {
            when(transport.request(any(), any(), any()))
                    .thenReturn(JsonMapper.builder().build().readTree(body));
            assertThatThrownBy(source::get)
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessage("Administrative read authentication unavailable");
        }
        when(transport.request(any(), any(), any()))
                .thenThrow(new IllegalStateException("synthetic-private-provider-detail"));
        assertThatThrownBy(source::get)
                .hasMessage("Administrative read authentication unavailable");
    }

    @Test
    void supportRoleOrApplicationCredentialsCannotBeSelectedAsTheReader() {
        for (String client :
                new String[] {
                    "jausi", "jausi-admin-support", "jausi-admin-roles", "invalid/client"
                }) {
            assertThatThrownBy(() ->
                            new StagingAdminReadTokenSource(client, "synthetic-read", transport))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        verifyNoInteractions(transport);
    }
}
