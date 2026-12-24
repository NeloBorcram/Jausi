package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Acceptance contract for separate, private, dormant administrative token sources. */
class StagingAdminTokenSourceTest {
    private static final URI ENDPOINT =
            URI.create("http://staging-keycloak:8080/realms/jausi/protocol/openid-connect/token");
    private static final String MOCK_SECRET = "mock+value&=:";
    private static final String RESPONSE =
            "{\"token_type\":\"Bearer\",\"access_token\":\"synthetic-token\",\"expires_in\":60}";
    private final StagingAdminTokenSource.ConnectionFactory connections =
            mock(StagingAdminTokenSource.ConnectionFactory.class);

    @Test
    void distinctServicePurposesSelectFixedClientsAndAuthenticateOnlyToPrivateStagingRealm()
            throws Exception {
        checkPurpose(StagingAdminTokenSource.Purpose.SUPPORT, "jausi-admin-support");
        checkPurpose(StagingAdminTokenSource.Purpose.ROLES, "jausi-admin-roles");
    }

    private void checkPurpose(StagingAdminTokenSource.Purpose purpose, String clientId)
            throws Exception {
        var factory = mock(StagingAdminTokenSource.ConnectionFactory.class);
        var connection = mock(HttpURLConnection.class);
        var output = new ByteArrayOutputStream();
        when(factory.open(ENDPOINT, Proxy.NO_PROXY)).thenReturn(connection);
        when(connection.getOutputStream()).thenReturn(output);
        when(connection.getResponseCode()).thenReturn(200);
        when(connection.getInputStream()).thenReturn(input(RESPONSE));

        var source =
                new StagingAdminTokenSource(
                        purpose, MOCK_SECRET, JsonMapper.builder().build(), factory);
        assertThat(source.get()).isEqualTo("synthetic-token");
        verify(factory).open(ENDPOINT, Proxy.NO_PROXY);
        verify(connection).setInstanceFollowRedirects(false);
        verify(connection).setConnectTimeout(1000);
        verify(connection).setReadTimeout(2000);
        verify(connection).setUseCaches(false);
        verify(connection).setRequestMethod("POST");
        verify(connection).setDoOutput(true);
        verify(connection).setRequestProperty("Accept", "application/json");
        verify(connection).setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        verify(connection).setRequestProperty("X-Forwarded-Proto", "https");
        verify(connection).setRequestProperty("X-Forwarded-Port", "443");
        verify(connection).setRequestProperty("X-Forwarded-Host", "auth-staging.jausi.at");
        var expected =
                Base64.getEncoder()
                        .encodeToString(
                                (clientId + ":mock%2Bvalue%26%3D%3A")
                                        .getBytes(StandardCharsets.US_ASCII));
        verify(connection).setRequestProperty("Authorization", "Basic " + expected);
        assertThat(output.toString(StandardCharsets.UTF_8))
                .isEqualTo("grant_type=client_credentials");
        verify(connection).setFixedLengthStreamingMode(output.size());
        verify(connection, never()).getErrorStream();
        verify(connection).disconnect();
    }

    @Test
    void neverCachesTokensOrReusesOneAfterAnyFailure() throws Exception {
        var connection = mock(HttpURLConnection.class);
        when(connections.open(ENDPOINT, Proxy.NO_PROXY)).thenReturn(connection);
        when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
        when(connection.getResponseCode()).thenReturn(200, 503, 200);
        when(connection.getInputStream())
                .thenReturn(
                        input(RESPONSE), input(RESPONSE.replace("synthetic-token", "new-token")));
        var source = source();
        assertThat(source.get()).isEqualTo("synthetic-token");
        unavailable(source);
        assertThat(source.get()).isEqualTo("new-token");
        verify(connections, times(3)).open(ENDPOINT, Proxy.NO_PROXY);
        verify(connection, times(2)).getInputStream();
        verify(connection, never()).getErrorStream();
        verify(connection, times(3)).disconnect();
    }

    @Test
    void invalidConfigurationFailsBeforeOpeningConnection() {
        for (String secret : Arrays.asList(null, "", " ", "test\r\nvalue", "x".repeat(4097))) {
            assertThatThrownBy(() ->
                            new StagingAdminTokenSource(
                                    StagingAdminTokenSource.Purpose.SUPPORT,
                                    secret,
                                    JsonMapper.builder().build(),
                                    connections))
                    .isInstanceOf(RuntimeException.class);
        }
        assertThatThrownBy(() ->
                        new StagingAdminTokenSource(
                                null, MOCK_SECRET, JsonMapper.builder().build(), connections))
                .isInstanceOf(RuntimeException.class);
        verifyNoInteractions(connections);
    }

    @Test
    void rejectsAnyNonSuccessStatusWithoutReadingOrRetrying() throws Exception {
        for (int status : List.of(201, 204, 301, 302, 307, 308, 400, 401, 403, 429, 500, 503)) {
            var factory = mock(StagingAdminTokenSource.ConnectionFactory.class);
            var connection = mock(HttpURLConnection.class);
            when(factory.open(ENDPOINT, Proxy.NO_PROXY)).thenReturn(connection);
            when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
            when(connection.getResponseCode()).thenReturn(status);

            unavailable(
                    new StagingAdminTokenSource(
                            StagingAdminTokenSource.Purpose.SUPPORT,
                            MOCK_SECRET,
                            JsonMapper.builder().build(),
                            factory));
            verify(factory).open(ENDPOINT, Proxy.NO_PROXY);
            verify(connection, never()).getInputStream();
            verify(connection, never()).getErrorStream();
            verify(connection).disconnect();
        }
    }

    @Test
    void rejectsMalformedAmbiguousExpiredOrOversizedResponses() throws Exception {
        for (String response :
                List.of(
                        "",
                        "null",
                        "[]",
                        "{}",
                        RESPONSE + "{}",
                        RESPONSE.replace("\"Bearer\"", "\"Basic\""),
                        RESPONSE.replace("\"synthetic-token\"", "\"\""),
                        RESPONSE.replace("\"synthetic-token\"", "\"test token\""),
                        RESPONSE.replace("\"synthetic-token\"", "\"test=token\""),
                        RESPONSE.replace("\"synthetic-token\"", "\"test\\r\\nvalue\""),
                        RESPONSE.replace("\"synthetic-token\"", "123"),
                        RESPONSE.replace("\"synthetic-token\"", "\"" + "a".repeat(16385) + "\""),
                        RESPONSE.replace("\"expires_in\":60", "\"expires_in\":0"),
                        RESPONSE.replace("\"expires_in\":60", "\"expires_in\":-1"),
                        RESPONSE.replace("\"expires_in\":60", "\"expires_in\":\"60\""),
                        RESPONSE.replace(",\"expires_in\":60", ""),
                        RESPONSE.replace(
                                "\"access_token\":",
                                "\"access_token\":\"other\",\"access_token\":"),
                        RESPONSE + " ".repeat(1_048_577))) {
            var factory = mock(StagingAdminTokenSource.ConnectionFactory.class);
            var connection = mock(HttpURLConnection.class);
            when(factory.open(ENDPOINT, Proxy.NO_PROXY)).thenReturn(connection);
            when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
            when(connection.getResponseCode()).thenReturn(200);
            when(connection.getInputStream()).thenReturn(input(response));

            unavailable(
                    new StagingAdminTokenSource(
                            StagingAdminTokenSource.Purpose.ROLES,
                            MOCK_SECRET,
                            JsonMapper.builder().build(),
                            factory));
            verify(factory).open(ENDPOINT, Proxy.NO_PROXY);
            verify(connection).disconnect();
        }
    }

    @Test
    void transportFailuresAreSanitizedAndNotRetried() throws Exception {
        when(connections.open(ENDPOINT, Proxy.NO_PROXY))
                .thenThrow(new IOException("mock-secret-provider-detail"));
        unavailable(source());
        verify(connections).open(ENDPOINT, Proxy.NO_PROXY);
    }

    private StagingAdminTokenSource source() {
        return new StagingAdminTokenSource(
                StagingAdminTokenSource.Purpose.SUPPORT,
                MOCK_SECRET,
                JsonMapper.builder().build(),
                connections);
    }

    private static void unavailable(StagingAdminTokenSource source) {
        assertThatThrownBy(source::get)
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Private identity service authentication unavailable")
                .hasNoCause();
    }

    private static ByteArrayInputStream input(String response) {
        return new ByteArrayInputStream(response.getBytes(StandardCharsets.UTF_8));
    }
}
