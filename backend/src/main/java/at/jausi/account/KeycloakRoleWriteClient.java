package at.jausi.account;

import java.net.URI;
import java.util.Objects;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/** Dormant role mapping writer. Only fresh authoritative role definitions may be passed here. */
// https://www.keycloak.org/docs-api/latest/rest-api/
final class KeycloakRoleWriteClient {
    private static final URI STAGING = URI.create("http://staging-keycloak:8080");
    private static final Pattern UUID =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    private static final Pattern SUBJECT = Pattern.compile("[A-Za-z0-9_-]{1,255}");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9._~+/-]+=*");

    @FunctionalInterface
    interface Transport {
        int request(URI endpoint, String method, String authorization, String jsonBody);
    }

    private final String client;
    private final URI origin;
    private final Supplier<String> tokenSource;
    private final Transport transport;

    KeycloakRoleWriteClient(
            URI origin,
            String applicationClientUuid,
            Supplier<String> tokenSource,
            Transport transport) {
        if (!STAGING.toString().equals(Objects.toString(origin, ""))
                || !validUuid(applicationClientUuid)) {
            throw new IllegalArgumentException("Invalid private role client configuration");
        }
        this.client = applicationClientUuid;
        this.origin = STAGING;
        this.tokenSource = Objects.requireNonNull(tokenSource);
        this.transport = Objects.requireNonNull(transport);
    }

    KeycloakRoleWriteClient(
            IdentityDeployment deployment,
            String applicationClientUuid,
            Supplier<String> tokenSource,
            Transport transport) {
        if (!validUuid(applicationClientUuid))
            throw new IllegalArgumentException("Invalid role client");
        this.origin = Objects.requireNonNull(deployment).origin();
        this.client = applicationClientUuid;
        this.tokenSource = Objects.requireNonNull(tokenSource);
        this.transport = Objects.requireNonNull(transport);
    }

    void grant(String subject, AppRole role, JsonNode definition) {
        change(subject, role, definition, "POST");
    }

    void revoke(String subject, AppRole role, JsonNode definition) {
        change(subject, role, definition, "DELETE");
    }

    private void change(String subject, AppRole role, JsonNode definition, String method) {
        if (subject == null
                || !SUBJECT.matcher(subject).matches()
                || role == null
                || role == AppRole.USER
                || definition == null
                || !definition.isObject()
                || !definition.path("id").isString()
                || !validUuid(definition.path("id").asString(""))
                || !definition.path("name").isString()
                || !role.name().equals(definition.path("name").asString(""))
                || !definition.path("containerId").isString()
                || !client.equals(definition.path("containerId").asString(""))
                || !definition.path("clientRole").isBoolean()
                || !definition.path("clientRole").asBoolean()
                || !definition.path("composite").isBoolean()
                || definition.path("composite").asBoolean()) {
            throw new IllegalArgumentException("Invalid linked identity or role definition");
        }
        // IDs and names are allowlisted before building this exact, minimal representation.
        String body =
                "[{\"id\":\""
                        + definition.path("id").asString("")
                        + "\",\"name\":\""
                        + role.name()
                        + "\"}]";
        URI endpoint =
                origin.resolve(
                        "/admin/realms/jausi/users/"
                                + subject
                                + "/role-mappings/clients/"
                                + client);
        try {
            String token = tokenSource.get();
            if (token == null
                    || token.length() > 16384
                    || !TOKEN.matcher(token).matches()
                    || transport.request(endpoint, method, "Bearer " + token, body) != 204) {
                throw unavailable();
            }
        } catch (RuntimeException failed) {
            // HTTP acknowledgement is not proof of effective role, owner safety or session
            // revocation.
            throw unavailable();
        }
    }

    private static boolean validUuid(String value) {
        return value != null && UUID.matcher(value).matches();
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Role operation not acknowledged");
    }
}
