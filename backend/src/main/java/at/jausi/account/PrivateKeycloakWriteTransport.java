package at.jausi.account;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.regex.Pattern;

/** Dormant direct transport for the exact private staging origin; no response body or app retry. */
final class PrivateKeycloakWriteTransport
        implements KeycloakSupportClient.Transport, KeycloakRoleWriteClient.Transport {
    private static final String ORIGIN = "http://staging-keycloak:8080";
    private static final String BASE = "/admin/realms/jausi/users/";
    private static final String UUID =
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    private static final Pattern PATH = Pattern.compile(BASE + "[A-Za-z0-9_-]{1,255}(/.*)?");
    private static final Pattern AUTH = Pattern.compile("Bearer [A-Za-z0-9._~+/-]+=*");
    private static final Pattern ROLE =
            Pattern.compile(
                    "\\[\\{\"id\":\"" + UUID + "\",\"name\":\"(OWNER|ADMIN|MODERATOR|DEV)\"\\}\\]");

    @FunctionalInterface
    interface ConnectionFactory {
        HttpURLConnection open(URI endpoint, Proxy proxy) throws IOException;
    }

    private final String clientUuid;
    private final ConnectionFactory connections;

    PrivateKeycloakWriteTransport(String clientUuid) {
        this(
                clientUuid,
                (endpoint, proxy) -> (HttpURLConnection) endpoint.toURL().openConnection(proxy));
    }

    PrivateKeycloakWriteTransport(String clientUuid, ConnectionFactory connections) {
        if (clientUuid == null || !clientUuid.matches(UUID)) {
            throw new IllegalArgumentException("Invalid staging role client configuration");
        }
        this.clientUuid = clientUuid;
        this.connections = Objects.requireNonNull(connections);
    }

    @Override
    public int request(URI endpoint, String method, String authorization, String jsonBody) {
        if (!allowed(endpoint, method, authorization, jsonBody)) throw unavailable();
        HttpURLConnection connection = null;
        try {
            connection = connections.open(endpoint, Proxy.NO_PROXY);
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(1000);
            connection.setReadTimeout(2000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Authorization", authorization);
            connection.setRequestProperty("X-Forwarded-Proto", "https");
            connection.setRequestProperty("X-Forwarded-Port", "443");
            connection.setRequestProperty("X-Forwarded-Host", "auth-staging.jausi.at");
            connection.setRequestMethod(method);
            connection.setDoOutput(true);
            byte[] body =
                    jsonBody == null ? new byte[0] : jsonBody.getBytes(StandardCharsets.UTF_8);
            if (jsonBody != null) connection.setRequestProperty("Content-Type", "application/json");
            // Streaming mode prevents automatically replaying buffered request bodies on
            // auth/redirect.
            connection.setFixedLengthStreamingMode(body.length);
            try (var output = connection.getOutputStream()) {
                output.write(body);
            }
            return connection.getResponseCode();
        } catch (IOException | RuntimeException failed) {
            throw unavailable();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private boolean allowed(URI endpoint, String method, String auth, String body) {
        if (endpoint == null
                || !ORIGIN.equals(endpoint.getScheme() + "://" + endpoint.getRawAuthority())
                || endpoint.getRawQuery() != null
                || endpoint.getRawFragment() != null
                || endpoint.getRawUserInfo() != null
                || auth == null
                || auth.length() > 16391
                || !AUTH.matcher(auth).matches()
                || (body != null && body.length() > 256)) return false;
        String path = endpoint.getRawPath();
        if (path == null || !PATH.matcher(path).matches()) return false;
        String rest = path.substring(BASE.length());
        int slash = rest.indexOf('/');
        String suffix = slash < 0 ? "" : rest.substring(slash);
        return switch (suffix) {
            case "" ->
                    "PUT".equals(method)
                            && ("{\"enabled\":true}".equals(body)
                                    || "{\"enabled\":false}".equals(body));
            case "/send-verify-email" -> "PUT".equals(method) && body == null;
            case "/execute-actions-email" ->
                    "PUT".equals(method) && "[\"UPDATE_PASSWORD\"]".equals(body);
            case "/logout" -> "POST".equals(method) && body == null;
            default ->
                    suffix.equals("/role-mappings/clients/" + clientUuid)
                            && ("POST".equals(method) || "DELETE".equals(method))
                            && body != null
                            && ROLE.matcher(body).matches();
        };
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Private identity write unavailable");
    }
}
