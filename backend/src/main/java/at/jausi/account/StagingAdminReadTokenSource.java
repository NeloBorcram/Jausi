package at.jausi.account;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Objects;
import java.util.function.Supplier;

/** Uses the separate read-only service credential, never a support or role-writer token. */
final class StagingAdminReadTokenSource implements Supplier<String> {
    private static final URI ENDPOINT =
            URI.create("http://staging-keycloak:8080/realms/jausi/protocol/openid-connect/token");
    private final URI endpoint;
    private final String authorization;
    private final KeycloakHttpSessionClient.Transport transport;

    StagingAdminReadTokenSource(
            String client, String secret, KeycloakHttpSessionClient.Transport transport) {
        this(client, secret, transport, IdentityDeployment.staging());
    }

    StagingAdminReadTokenSource(
            String client,
            String secret,
            KeycloakHttpSessionClient.Transport transport,
            IdentityDeployment deployment) {
        endpoint = deployment.origin().resolve("/realms/jausi/protocol/openid-connect/token");
        if (client == null
                || !client.matches("[A-Za-z0-9_-]{1,255}")
                || client.equals("jausi-account-deletion")
                || client.equals("jausi")
                || client.startsWith("jausi-admin-")
                || !StagingAdminActionsConfiguration.validSecret(secret)) {
            throw new IllegalArgumentException("Invalid private read configuration");
        }
        authorization =
                "Basic "
                        + Base64.getEncoder()
                                .encodeToString(
                                        (encode(client) + ":" + encode(secret))
                                                .getBytes(StandardCharsets.US_ASCII));
        this.transport = Objects.requireNonNull(transport);
    }

    @Override
    public String get() {
        try {
            var value = transport.request(endpoint, authorization, "grant_type=client_credentials");
            if (value == null
                    || !value.isObject()
                    || !value.path("token_type").isString()
                    || !"Bearer".equalsIgnoreCase(value.path("token_type").asString())
                    || !value.path("access_token").isString()
                    || !value.path("expires_in").isIntegralNumber()
                    || value.path("expires_in").asLong() <= 0) throw unavailable();
            String token = value.path("access_token").asString();
            if (token.length() > 16384 || !token.matches("[A-Za-z0-9._~+/-]+=*"))
                throw unavailable();
            return token;
        } catch (RuntimeException failed) {
            throw unavailable();
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Administrative read authentication unavailable");
    }
}
