package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.StagingAdminTokenSource.Purpose;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;

class StagingAdminWriteTransportTest {
    private static final String CLIENT = "76bf5a55-a5bb-4a05-acab-229f3d9b40bd";
    private static final String ORIGIN = "http://staging-keycloak:8080";
    private static final String USER = "/admin/realms/jausi/users/synthetic-subject";
    private static final URI SUPPORT = URI.create(ORIGIN + USER);
    private static final URI LOGOUT = URI.create(ORIGIN + USER + "/logout");
    private static final URI ROLES = URI.create(ORIGIN + USER + "/role-mappings/clients/" + CLIENT);
    private static final String AUTH = "Bearer synthetic-token";
    private static final String ENABLE = "{\"enabled\":true}";
    private static final String ROLE = "[{\"id\":\"" + CLIENT + "\",\"name\":\"ADMIN\"}]";

    @Test
    void constructionIsDormantAndRejectsInvalidConfiguration() {
        var factory = mock(StagingAdminWriteTransport.ConnectionFactory.class);
        new StagingAdminWriteTransport(Purpose.SUPPORT, CLIENT, factory);
        new StagingAdminWriteTransport(Purpose.ROLES, CLIENT, factory);
        assertThatThrownBy(() -> new StagingAdminWriteTransport(Purpose.ROLES, "invalid", factory))
                .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(factory);
    }

    @Test
    void allowedOperationsUseFixedPrivateDestinationAndNeverReadResponses() throws Exception {
        check(Purpose.SUPPORT, SUPPORT, "PUT", ENABLE);
        check(Purpose.SUPPORT, SUPPORT, "PUT", "{\"enabled\":false}");
        check(Purpose.SUPPORT, LOGOUT, "POST", null);
        check(Purpose.ROLES, ROLES, "POST", ROLE);
        check(Purpose.ROLES, ROLES, "DELETE", ROLE);
    }

    @Test
    void rejectsWrongDestinationMethodPurposeAndPayloadBeforeOpening() {
        var factory = mock(StagingAdminWriteTransport.ConnectionFactory.class);
        var support = new StagingAdminWriteTransport(Purpose.SUPPORT, CLIENT, factory);
        var roles = new StagingAdminWriteTransport(Purpose.ROLES, CLIENT, factory);
        for (String endpoint :
                List.of(
                        "https://auth-staging.jausi.at" + USER,
                        "http://production-keycloak:8080" + USER,
                        "http://staging-keycloak:8081" + USER,
                        "http://example.test@staging-keycloak:8080" + USER,
                        ORIGIN + USER + "?next=other",
                        ORIGIN + USER + "#other",
                        ORIGIN + USER + "/../other",
                        ORIGIN + USER + "%2fother",
                        ORIGIN + USER + "/send-verify-email",
                        ORIGIN + "/admin/realms/master/users/other")) {
            rejected(support, URI.create(endpoint), "PUT", AUTH, ENABLE);
        }
        rejected(support, SUPPORT, "GET", AUTH, null);
        rejected(support, SUPPORT, "PUT", AUTH, "x".repeat(257));
        rejected(support, LOGOUT, "POST", AUTH, "{}");
        rejected(support, ROLES, "POST", AUTH, ROLE);
        rejected(roles, SUPPORT, "PUT", AUTH, ENABLE);
        rejected(roles, ROLES, "GET", AUTH, ROLE);
        rejected(roles, ROLES, "POST", AUTH, ROLE.replace("ADMIN", "USER"));
        rejected(roles, ROLES, "POST", AUTH, ROLE + ROLE);
        rejected(
                roles,
                URI.create(ORIGIN + USER + "/role-mappings/clients/other"),
                "POST",
                AUTH,
                ROLE);
        rejected(support, SUPPORT, "PUT", "Bearer x\r\nX: y", ENABLE);
        rejected(support, SUPPORT, "PUT", "Bearer " + "x".repeat(16385), ENABLE);
        rejected(support, SUPPORT, "PUT", null, ENABLE);
        verifyNoInteractions(factory);
    }

    @Test
    void rejectsNon204AndTimeoutWithoutRetryReadingOrLeaking() throws Exception {
        for (int status : List.of(200, 201, 202, 301, 302, 307, 308, 401, 403, 429, 500, 503)) {
            var factory = mock(StagingAdminWriteTransport.ConnectionFactory.class);
            var connection = mock(HttpURLConnection.class);
            when(factory.open(SUPPORT, Proxy.NO_PROXY)).thenReturn(connection);
            when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
            when(connection.getResponseCode()).thenReturn(status);

            rejected(
                    new StagingAdminWriteTransport(Purpose.SUPPORT, CLIENT, factory),
                    SUPPORT,
                    "PUT",
                    AUTH,
                    ENABLE);
            verify(factory).open(SUPPORT, Proxy.NO_PROXY);
            verify(connection, never()).getInputStream();
            verify(connection, never()).getErrorStream();
            verify(connection).disconnect();
        }

        var factory = mock(StagingAdminWriteTransport.ConnectionFactory.class);
        var connection = mock(HttpURLConnection.class);
        when(factory.open(ROLES, Proxy.NO_PROXY)).thenReturn(connection);
        when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
        when(connection.getResponseCode()).thenThrow(new SocketTimeoutException("provider-secret"));
        rejected(
                new StagingAdminWriteTransport(Purpose.ROLES, CLIENT, factory),
                ROLES,
                "POST",
                AUTH,
                ROLE);
        verify(factory).open(ROLES, Proxy.NO_PROXY);
        verify(connection).disconnect();
    }

    private static void check(Purpose purpose, URI endpoint, String method, String body)
            throws Exception {
        var factory = mock(StagingAdminWriteTransport.ConnectionFactory.class);
        var connection = mock(HttpURLConnection.class);
        var output = new ByteArrayOutputStream();
        when(factory.open(endpoint, Proxy.NO_PROXY)).thenReturn(connection);
        when(connection.getOutputStream()).thenReturn(output);
        when(connection.getResponseCode()).thenReturn(204);

        assertThat(
                        new StagingAdminWriteTransport(purpose, CLIENT, factory)
                                .request(endpoint, method, AUTH, body))
                .isEqualTo(204);
        verify(factory).open(endpoint, Proxy.NO_PROXY);
        verify(connection).setInstanceFollowRedirects(false);
        verify(connection).setConnectTimeout(1000);
        verify(connection).setReadTimeout(2000);
        verify(connection).setUseCaches(false);
        verify(connection).setRequestMethod(method);
        verify(connection).setDoOutput(true);
        verify(connection).setRequestProperty("Authorization", AUTH);
        verify(connection).setRequestProperty("X-Forwarded-Host", "auth-staging.jausi.at");
        verify(connection).setRequestProperty("X-Forwarded-Proto", "https");
        verify(connection).setRequestProperty("X-Forwarded-Port", "443");
        if (body != null) {
            verify(connection).setRequestProperty("Content-Type", "application/json");
        }
        assertThat(output.toString(StandardCharsets.US_ASCII)).isEqualTo(body == null ? "" : body);
        verify(connection).setFixedLengthStreamingMode(output.size());
        verify(connection, never()).getInputStream();
        verify(connection, never()).getErrorStream();
        verify(connection).disconnect();
    }

    private static void rejected(
            StagingAdminWriteTransport transport,
            URI endpoint,
            String method,
            String auth,
            String body) {
        assertThatThrownBy(() -> transport.request(endpoint, method, auth, body))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Private administrative write not acknowledged")
                .hasNoCause();
    }
}
