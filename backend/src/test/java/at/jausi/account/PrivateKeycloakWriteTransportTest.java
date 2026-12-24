package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Acceptance contract for the real staging write transport without network or credentials. */
class PrivateKeycloakWriteTransportTest {
    private static final String ORIGIN = "http://staging-keycloak:8080";
    private static final String USER = "/admin/realms/jausi/users/synthetic-user_123";
    private static final String CLIENT = "11111111-2222-4333-8444-555555555555";
    private static final String ROLE = "66666666-7777-4888-8999-aaaaaaaaaaaa";
    private static final String MAPPING = USER + "/role-mappings/clients/" + CLIENT;
    private static final String BEARER = "Bearer synthetic-test-token";
    private static final String ROLE_BODY = "[{\"id\":\"" + ROLE + "\",\"name\":\"ADMIN\"}]";

    private final PrivateKeycloakWriteTransport.ConnectionFactory connections =
            mock(PrivateKeycloakWriteTransport.ConnectionFactory.class);
    private final PrivateKeycloakWriteTransport transport =
            new PrivateKeycloakWriteTransport(CLIENT, connections);

    @Test
    void exactSupportWritesUseDirectConnectionWithBoundedTimeoutsAndFixedLength() throws Exception {
        success(USER, "PUT", "{\"enabled\":true}");
        success(USER, "PUT", "{\"enabled\":false}");
        success(USER + "/send-verify-email", "PUT", null);
        success(USER + "/execute-actions-email", "PUT", "[\"UPDATE_PASSWORD\"]");
        success(USER + "/logout", "POST", null);
    }

    @Test
    void exactApplicationRoleMappingWritesUseTheSameSafeTransport() throws Exception {
        for (String roleName : List.of("OWNER", "ADMIN", "MODERATOR", "DEV")) {
            String body = ROLE_BODY.replace("ADMIN", roleName);
            success(MAPPING, "POST", body);
            success(MAPPING, "DELETE", body);
        }
    }

    @Test
    void malformedClientConfigurationIsRejectedBeforeConnectionFactoryIsConsulted() {
        for (String client :
                Arrays.asList(null, "", ".", "..", "a/b", "a%2fb", "a?b", "a#b", "a".repeat(256))) {
            assertThatThrownBy(() -> new PrivateKeycloakWriteTransport(client, connections))
                    .isInstanceOf(RuntimeException.class);
        }
        verifyNoInteractions(connections);
    }

    @Test
    void productionDirectPublicUserInfoQueryAndFragmentOriginsNeverOpenConnections() {
        for (String endpoint :
                List.of(
                        "http://production-keycloak:8080" + USER,
                        "https://auth-staging.jausi.at" + USER,
                        "http://localhost:8080" + USER,
                        "http://staging-keycloak.evil.invalid:8080" + USER,
                        "http://staging-keycloak:8081" + USER,
                        "http://staging-keycloak" + USER,
                        "https://staging-keycloak:8080" + USER,
                        "http://test@staging-keycloak:8080" + USER,
                        ORIGIN + USER + "?redirect=other",
                        ORIGIN + USER + "#other",
                        USER)) {
            reject(endpoint, "PUT", BEARER, "{\"enabled\":false}");
        }
        verifyNoInteractions(connections);
    }

    @Test
    void arbitraryRoutesEscapedSubjectsAndOtherServicesCannotReachNetwork() {
        for (String path :
                List.of(
                        "/realms/jausi/protocol/openid-connect/token",
                        "/admin/realms/master/users/synthetic-user",
                        "/admin/realms/jausi/users",
                        "/admin/realms/jausi/users/",
                        "/admin/realms/jausi/users/..",
                        "/admin/realms/jausi/users/%2e%2e",
                        "/admin/realms/jausi/users/a%2fb",
                        "/admin/realms/jausi/users/a%5cb",
                        "/admin/realms/jausi/users/%61",
                        "/admin/realms/jausi/users/" + "a".repeat(256),
                        USER + "/sessions",
                        USER + "/reset-password",
                        USER + "/groups",
                        USER + "/",
                        USER + "/role-mappings/realm",
                        USER + "/role-mappings/clients",
                        MAPPING + "/composite",
                        USER + "/role-mappings/clients/99999999-2222-4333-8444-555555555555")) {
            reject(ORIGIN + path, "PUT", BEARER, "{\"enabled\":false}");
            reject(ORIGIN + path, "PUT", BEARER, "[\"UPDATE_PASSWORD\"]");
            reject(ORIGIN + path, "PUT", BEARER, null);
            reject(ORIGIN + path, "POST", BEARER, null);
            reject(ORIGIN + path, "POST", BEARER, ROLE_BODY);
            reject(ORIGIN + path, "DELETE", BEARER, ROLE_BODY);
        }
        verifyNoInteractions(connections);
    }

    @Test
    void knownRoutesStillRejectOtherMethodsAndWrongOperationPayloads() {
        for (String method :
                List.of("GET", "HEAD", "PATCH", "OPTIONS", "TRACE", "put", "POST", "DELETE")) {
            reject(ORIGIN + USER, method, BEARER, "{\"enabled\":false}");
        }
        reject(ORIGIN + USER + "/logout", "PUT", BEARER, null);
        reject(ORIGIN + USER + "/logout", "POST", BEARER, "{}");
        reject(ORIGIN + USER + "/send-verify-email", "PUT", BEARER, "{}");
        reject(ORIGIN + USER + "/send-verify-email", "POST", BEARER, null);
        reject(ORIGIN + USER + "/execute-actions-email", "PUT", BEARER, null);
        reject(ORIGIN + MAPPING, "PUT", BEARER, ROLE_BODY);
        for (String body :
                Arrays.asList(
                        null,
                        "",
                        "{}",
                        "{\"enabled\":\"false\"}",
                        "{\"enabled\":false,\"email\":\"another@example.invalid\"}",
                        "{\"enabled\":false,\"enabled\":true}",
                        "{\"enabled\":false}{}",
                        "{\"enabled\":false")) {
            reject(ORIGIN + USER, "PUT", BEARER, body);
        }
        for (String body :
                List.of(
                        "[]",
                        "[\"VERIFY_EMAIL\"]",
                        "[\"UPDATE_PASSWORD\",\"CONFIGURE_TOTP\"]",
                        "[\"UPDATE_PASSWORD\"][]",
                        "\"UPDATE_PASSWORD\"")) {
            reject(ORIGIN + USER + "/execute-actions-email", "PUT", BEARER, body);
        }
        verifyNoInteractions(connections);
    }

    @Test
    void roleMappingMustContainOnlyOneKnownRoleWithExactSafeFields() {
        for (String body :
                Arrays.asList(
                        null,
                        "",
                        "{}",
                        "[]",
                        "[{\"name\":\"ADMIN\"}]",
                        "[{\"id\":\"../other\",\"name\":\"ADMIN\"}]",
                        "[{\"id\":\"" + ROLE + "\",\"name\":\"USER\"}]",
                        "[{\"id\":\"" + ROLE + "\",\"name\":\"realm-admin\"}]",
                        "[{\"id\":\"" + ROLE + "\",\"name\":\"ADMIN\",\"name\":\"OWNER\"}]",
                        "[{\"id\":\"" + ROLE + "\",\"name\":\"ADMIN\",\"clientRole\":false}]",
                        ROLE_BODY + "{}",
                        "[{\"id\":\""
                                + ROLE
                                + "\",\"name\":\"ADMIN\"},{\"id\":\""
                                + ROLE
                                + "\",\"name\":\"OWNER\"}]")) {
            reject(ORIGIN + MAPPING, "POST", BEARER, body);
            reject(ORIGIN + MAPPING, "DELETE", BEARER, body);
        }
        verifyNoInteractions(connections);
    }

    @Test
    void oversizedAndInvalidBearerOrJsonNeverReachNetwork() {
        for (String auth :
                Arrays.asList(
                        null,
                        "",
                        "Basic abc",
                        "bearer abc",
                        "Bearer ",
                        "Bearer abc def",
                        "Bearer abc\r\nX-Test: hi",
                        "Bearer a=b",
                        "Bearer " + "a".repeat(16385))) {
            reject(ORIGIN + USER, "PUT", auth, "{\"enabled\":false}");
        }
        reject(ORIGIN + USER, "PUT", BEARER, "{\"enabled\":false}" + " ".repeat(1_048_576));
        reject(ORIGIN + MAPPING, "POST", BEARER, ROLE_BODY + " ".repeat(1_048_576));
        verifyNoInteractions(connections);
    }

    @Test
    void ambiguousOrRejectedResponsesAreNeverReadOrRetried() throws Exception {
        URI endpoint = URI.create(ORIGIN + USER + "/logout");
        for (int status : List.of(200, 202, 301, 302, 307, 308, 401, 403, 429, 500, 503)) {
            var factory = mock(PrivateKeycloakWriteTransport.ConnectionFactory.class);
            var connection = mock(HttpURLConnection.class);
            when(factory.open(endpoint, Proxy.NO_PROXY)).thenReturn(connection);
            when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
            when(connection.getResponseCode()).thenReturn(status);

            var subject = new PrivateKeycloakWriteTransport(CLIENT, factory);
            assertThat(subject.request(endpoint, "POST", BEARER, null)).isEqualTo(status);

            verify(factory).open(endpoint, Proxy.NO_PROXY);
            verify(connection).getResponseCode();
            verify(connection).setInstanceFollowRedirects(false);
            verify(connection, never()).getInputStream();
            verify(connection, never()).getErrorStream();
            verify(connection).disconnect();
        }
    }

    @Test
    void writeOrConnectionFailureIsSanitizedAndNeverRetransmitted() throws Exception {
        URI endpoint = URI.create(ORIGIN + USER);
        var connection = mock(HttpURLConnection.class);
        when(connections.open(endpoint, Proxy.NO_PROXY)).thenReturn(connection);
        when(connection.getOutputStream()).thenReturn(new ByteArrayOutputStream());
        when(connection.getResponseCode())
                .thenThrow(new IOException("synthetic-secret-provider-detail"));

        assertThatThrownBy(() -> transport.request(endpoint, "PUT", BEARER, "{\"enabled\":false}"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageNotContaining("synthetic-secret-provider-detail")
                .hasNoCause();
        verify(connections).open(endpoint, Proxy.NO_PROXY);
        verify(connection).getResponseCode();
        verify(connection, never()).getInputStream();
        verify(connection, never()).getErrorStream();
        verify(connection).disconnect();
    }

    @Test
    void openingFactoryFailureIsSanitizedAndNotRepeated() throws Exception {
        URI endpoint = URI.create(ORIGIN + USER);
        when(connections.open(endpoint, Proxy.NO_PROXY))
                .thenThrow(new IOException("synthetic-secret-provider-detail"));
        assertThatThrownBy(() -> transport.request(endpoint, "PUT", BEARER, "{\"enabled\":false}"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageNotContaining("synthetic-secret-provider-detail")
                .hasNoCause();
        verify(connections).open(endpoint, Proxy.NO_PROXY);
    }

    private void success(String path, String method, String body) throws Exception {
        var factory = mock(PrivateKeycloakWriteTransport.ConnectionFactory.class);
        var connection = mock(HttpURLConnection.class);
        URI endpoint = URI.create(ORIGIN + path);
        var written = new ByteArrayOutputStream();
        when(factory.open(endpoint, Proxy.NO_PROXY)).thenReturn(connection);
        when(connection.getOutputStream()).thenReturn(written);
        when(connection.getResponseCode()).thenReturn(204);

        assertThat(
                        new PrivateKeycloakWriteTransport(CLIENT, factory)
                                .request(endpoint, method, BEARER, body))
                .isEqualTo(204);

        byte[] expected = body == null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
        assertThat(written.toByteArray()).isEqualTo(expected);
        verify(factory).open(endpoint, Proxy.NO_PROXY);
        verify(connection).setInstanceFollowRedirects(false);
        verify(connection).setConnectTimeout(1000);
        verify(connection).setReadTimeout(2000);
        verify(connection).setUseCaches(false);
        verify(connection).setRequestProperty("Authorization", BEARER);
        verify(connection).setRequestProperty("X-Forwarded-Proto", "https");
        verify(connection).setRequestProperty("X-Forwarded-Port", "443");
        verify(connection).setRequestProperty("X-Forwarded-Host", "auth-staging.jausi.at");
        verify(connection).setRequestMethod(method);
        verify(connection).setDoOutput(true);
        verify(connection).setFixedLengthStreamingMode(expected.length);
        if (body != null) verify(connection).setRequestProperty("Content-Type", "application/json");
        verify(connection).getOutputStream();
        verify(connection).getResponseCode();
        verify(connection, never()).getInputStream();
        verify(connection, never()).getErrorStream();
        verify(connection).disconnect();
    }

    private void reject(String endpoint, String method, String auth, String body) {
        assertThatThrownBy(() -> transport.request(URI.create(endpoint), method, auth, body))
                .as("%s %s", method, endpoint)
                .isInstanceOf(RuntimeException.class);
    }
}
