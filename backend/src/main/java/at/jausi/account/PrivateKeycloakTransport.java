package at.jausi.account;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Bounded, direct calls to the selected private Docker Keycloak origin; no redirects. */
final class PrivateKeycloakTransport implements KeycloakHttpSessionClient.Transport {
    private static final int MAX_RESPONSE = 1_048_576;
    private final URI origin;
    private final String issuerHost;
    private final JsonMapper json;

    PrivateKeycloakTransport(URI origin, String issuerHost, JsonMapper json) {
        this.origin = Objects.requireNonNull(origin);
        this.issuerHost = Objects.requireNonNull(issuerHost);
        this.json = Objects.requireNonNull(json);
    }

    @Override
    public JsonNode request(URI endpoint, String authorization, String form) {
        if (!origin.getScheme().equals(endpoint.getScheme())
                || !origin.getAuthority().equals(endpoint.getAuthority())
                || endpoint.getRawUserInfo() != null
                || endpoint.getRawQuery() != null
                || endpoint.getRawFragment() != null) {
            throw unavailable();
        }
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) endpoint.toURL().openConnection(Proxy.NO_PROXY);
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(1000);
            connection.setReadTimeout(2000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Authorization", authorization);
            // Keycloak requires HTTPS for the realm; only the private network carries this HTTP.
            connection.setRequestProperty("X-Forwarded-Proto", "https");
            connection.setRequestProperty("X-Forwarded-Port", "443");
            connection.setRequestProperty("X-Forwarded-Host", issuerHost);
            if (form != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                byte[] body = form.getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(body.length);
                try (var output = connection.getOutputStream()) {
                    output.write(body);
                }
            } else {
                connection.setRequestMethod("GET");
            }
            if (connection.getResponseCode() != 200) throw unavailable();
            try (var input = connection.getInputStream()) {
                byte[] bytes = input.readNBytes(MAX_RESPONSE + 1);
                if (bytes.length > MAX_RESPONSE) throw unavailable();
                return json.readTree(bytes);
            }
        } catch (IOException | RuntimeException exception) {
            // Do not surface response bodies, endpoint user IDs, or authorization headers.
            throw unavailable();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Identity session source unavailable");
    }
}
