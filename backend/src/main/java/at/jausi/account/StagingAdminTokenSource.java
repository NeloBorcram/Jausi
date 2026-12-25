package at.jausi.account;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Objects;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Dormant, separate client credential sources. No Spring bean, cache or fallback. */
final class StagingAdminTokenSource implements Supplier<String> {
    private static final URI ENDPOINT =
            URI.create("http://staging-keycloak:8080/realms/jausi/protocol/openid-connect/token");
    private static final byte[] FORM =
            "grant_type=client_credentials".getBytes(StandardCharsets.US_ASCII);
    private static final int MAX_RESPONSE = 1_048_576;
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9._~+/-]+=*");

    enum Purpose {
        SUPPORT("jausi-admin-support"),
        ROLES("jausi-admin-roles"),
        DELETION("jausi-account-deletion");

        private final String clientId;

        Purpose(String clientId) {
            this.clientId = clientId;
        }
    }

    @FunctionalInterface
    interface ConnectionFactory {
        HttpURLConnection open(URI endpoint, Proxy proxy) throws IOException;
    }

    private final URI endpoint;
    private final String forwardedHost;
    private final String authorization;
    private final JsonMapper json;
    private final ConnectionFactory connections;

    StagingAdminTokenSource(Purpose purpose, String secret, JsonMapper json) {
        this(
                purpose,
                secret,
                json,
                (endpoint, proxy) -> (HttpURLConnection) endpoint.toURL().openConnection(proxy));
    }

    StagingAdminTokenSource(
            Purpose purpose, String secret, JsonMapper json, ConnectionFactory connections) {
        this(purpose, secret, json, connections, IdentityDeployment.staging());
    }

    StagingAdminTokenSource(
            Purpose purpose, String secret, JsonMapper json, IdentityDeployment deployment) {
        this(
                purpose,
                secret,
                json,
                (endpoint, proxy) -> (HttpURLConnection) endpoint.toURL().openConnection(proxy),
                deployment);
    }

    private StagingAdminTokenSource(
            Purpose purpose,
            String secret,
            JsonMapper json,
            ConnectionFactory connections,
            IdentityDeployment deployment) {
        endpoint = deployment.origin().resolve("/realms/jausi/protocol/openid-connect/token");
        forwardedHost = deployment.forwardedHost();
        if (purpose == null
                || secret == null
                || secret.isBlank()
                || secret.length() > 4096
                || secret.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("Invalid private identity service configuration");
        }
        authorization =
                "Basic "
                        + Base64.getEncoder()
                                .encodeToString(
                                        (purpose.clientId
                                                        + ":"
                                                        + URLEncoder.encode(
                                                                secret, StandardCharsets.UTF_8))
                                                .getBytes(StandardCharsets.US_ASCII));
        this.json =
                Objects.requireNonNull(json)
                        .rebuild()
                        .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
                        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                        .build();
        this.connections = Objects.requireNonNull(connections);
    }

    @Override
    public String get() {
        HttpURLConnection connection = null;
        try {
            connection = connections.open(endpoint, Proxy.NO_PROXY);
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(1000);
            connection.setReadTimeout(2000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Authorization", authorization);
            connection.setRequestProperty("X-Forwarded-Proto", "https");
            connection.setRequestProperty("X-Forwarded-Port", "443");
            connection.setRequestProperty("X-Forwarded-Host", forwardedHost);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            connection.setFixedLengthStreamingMode(FORM.length);
            try (var output = connection.getOutputStream()) {
                output.write(FORM);
            }
            if (connection.getResponseCode() != 200) throw unavailable();
            try (var input = connection.getInputStream()) {
                byte[] bytes = input.readNBytes(MAX_RESPONSE + 1);
                if (bytes.length > MAX_RESPONSE) throw unavailable();
                return readToken(json.readTree(bytes));
            }
        } catch (IOException | RuntimeException failed) {
            // Provider details, client credentials and access tokens never cross this boundary.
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

    private static String readToken(JsonNode response) {
        if (response == null
                || !response.isObject()
                || !response.path("token_type").isString()
                || !"Bearer".equalsIgnoreCase(response.path("token_type").asString())
                || !response.path("access_token").isString()
                || !response.path("expires_in").isIntegralNumber()
                || response.path("expires_in").asLong() <= 0) {
            throw unavailable();
        }
        String token = response.path("access_token").asString();
        if (token.length() > 16384 || !TOKEN.matcher(token).matches()) throw unavailable();
        return token;
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Private identity service authentication unavailable");
    }
}
