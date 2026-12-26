package at.jausi.account;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.regex.Pattern;

/** Dormant, purpose-bound staging write transport. A 204 is acknowledgement, not completion. */
final class StagingAdminWriteTransport
        implements KeycloakSupportClient.Transport, KeycloakRoleWriteClient.Transport {
    private static final URI ORIGIN = URI.create("http://staging-keycloak:8080");
    private static final String UUID =
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    private static final String USER = "/admin/realms/jausi/users/[A-Za-z0-9_-]{1,255}";
    private static final Pattern SUPPORT_USER = Pattern.compile(USER);
    private static final Pattern SUPPORT_LOGOUT = Pattern.compile(USER + "/logout");
    private static final Pattern BEARER = Pattern.compile("Bearer [A-Za-z0-9._~+/-]+=*");
    private static final Pattern ROLE_BODY =
            Pattern.compile(
                    "\\[\\{\"id\":\""
                            + UUID
                            + "\",\"name\":\"(?:OWNER|ADMIN|MODERATOR|DEV)\"\\}\\]");

    @FunctionalInterface
    interface ConnectionFactory {
        HttpURLConnection open(URI endpoint, Proxy proxy) throws IOException;
    }

    private final URI origin;
    private final String forwardedHost;
    private final boolean gateway;
    private final StagingAdminTokenSource.Purpose purpose;
    private final Pattern rolesPath;
    private final ConnectionFactory connections;

    StagingAdminWriteTransport(StagingAdminTokenSource.Purpose purpose, String applicationClient) {
        this(
                purpose,
                applicationClient,
                (endpoint, proxy) -> (HttpURLConnection) endpoint.toURL().openConnection(proxy));
    }

    StagingAdminWriteTransport(
            StagingAdminTokenSource.Purpose purpose,
            String applicationClient,
            ConnectionFactory connections) {
        this(IdentityDeployment.staging(), purpose, applicationClient, connections);
    }

    StagingAdminWriteTransport(
            IdentityDeployment deployment,
            StagingAdminTokenSource.Purpose purpose,
            String applicationClient) {
        this(
                deployment,
                purpose,
                applicationClient,
                (endpoint, proxy) -> (HttpURLConnection) endpoint.toURL().openConnection(proxy));
    }

    StagingAdminWriteTransport(
            IdentityDeployment deployment,
            StagingAdminTokenSource.Purpose purpose,
            String applicationClient,
            ConnectionFactory connections) {
        this(deployment, purpose, applicationClient, connections, false);
    }

    StagingAdminWriteTransport(
            IdentityDeployment deployment,
            StagingAdminTokenSource.Purpose purpose,
            String applicationClient,
            boolean gateway) {
        this(
                deployment,
                purpose,
                applicationClient,
                (endpoint, proxy) -> (HttpURLConnection) endpoint.toURL().openConnection(proxy),
                gateway);
    }

    private StagingAdminWriteTransport(
            IdentityDeployment deployment,
            StagingAdminTokenSource.Purpose purpose,
            String applicationClient,
            ConnectionFactory connections,
            boolean gateway) {
        if (gateway && purpose != StagingAdminTokenSource.Purpose.SUPPORT)
            throw new IllegalArgumentException("Invalid gateway purpose");
        this.gateway = gateway;
        origin = gateway ? deployment.supportOrigin() : deployment.origin();
        forwardedHost = deployment.forwardedHost();
        if (purpose == null || applicationClient == null || !applicationClient.matches(UUID)) {
            throw new IllegalArgumentException("Invalid private write transport configuration");
        }
        this.purpose = purpose;
        this.rolesPath =
                Pattern.compile(
                        USER + "/role-mappings/clients/" + Pattern.quote(applicationClient));
        this.connections = Objects.requireNonNull(connections);
    }

    @Override
    public int request(URI endpoint, String method, String authorization, String jsonBody) {
        if (!allowed(endpoint, method, jsonBody)
                || authorization == null
                || authorization.length() > 16391
                || !BEARER.matcher(authorization).matches()) {
            throw unavailable();
        }
        byte[] body = jsonBody == null ? new byte[0] : jsonBody.getBytes(StandardCharsets.US_ASCII);
        HttpURLConnection connection = null;
        try {
            connection = connections.open(endpoint, Proxy.NO_PROXY);
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(1000);
            connection.setReadTimeout(gateway ? 12000 : 2000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Authorization", authorization);
            connection.setRequestProperty("X-Forwarded-Proto", "https");
            connection.setRequestProperty("X-Forwarded-Port", "443");
            connection.setRequestProperty("X-Forwarded-Host", forwardedHost);
            connection.setRequestMethod(method);
            connection.setDoOutput(true);
            if (jsonBody != null) {
                connection.setRequestProperty("Content-Type", "application/json");
            }
            // Stream even an empty logout body. Never buffer a request for automatic replay.
            connection.setFixedLengthStreamingMode(body.length);
            try (var output = connection.getOutputStream()) {
                output.write(body);
            }
            if (connection.getResponseCode() != 204) throw unavailable();
            return 204;
        } catch (IOException | RuntimeException failed) {
            // Never disclose provider payloads, endpoints, credentials or retry a mutation.
            throw unavailable();
        } finally {
            if (connection != null) {
                try {
                    connection.disconnect();
                } catch (RuntimeException failed) {
                    throw unavailable();
                }
            }
        }
    }

    private boolean allowed(URI endpoint, String method, String body) {
        if (endpoint == null
                || !origin.getScheme().equals(endpoint.getScheme())
                || !origin.getRawAuthority().equals(endpoint.getRawAuthority())
                || endpoint.getRawUserInfo() != null
                || endpoint.getRawQuery() != null
                || endpoint.getRawFragment() != null
                || endpoint.getRawPath() == null
                || endpoint.getRawPath().length() > 512
                || (body != null && body.length() > 256)) {
            return false;
        }
        String path = endpoint.getRawPath();
        return switch (purpose) {
            case DELETION -> false;
            case SUPPORT ->
                    ("PUT".equals(method)
                                    && SUPPORT_USER.matcher(path).matches()
                                    && ("{\"enabled\":true}".equals(body)
                                            || "{\"enabled\":false}".equals(body)))
                            || ("POST".equals(method)
                                    && SUPPORT_LOGOUT.matcher(path).matches()
                                    && body == null);
            case ROLES ->
                    ("POST".equals(method) || "DELETE".equals(method))
                            && rolesPath.matcher(path).matches()
                            && body != null
                            && ROLE_BODY.matcher(body).matches();
        };
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Private administrative write not acknowledged");
    }
}
