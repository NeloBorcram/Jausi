package at.jausi.account;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Base64;
import java.util.Objects;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/** Use a separate service client. Do not retain user or session state in the app. */
// https://www.keycloak.org/docs-api/latest/rest-api/
final class KeycloakHttpSessionClient implements KeycloakSessionClient {
    @FunctionalInterface
    interface Transport {
        JsonNode request(URI endpoint, String authorization, String form);
    }

    private static final String TOKEN = "/realms/jausi/protocol/openid-connect/token";
    private static final String USERS = "/admin/realms/jausi/users/";
    private final URI origin;
    private final String authorization;
    private final String applicationClientUuid;
    private final Clock clock;
    private final Transport transport;

    KeycloakHttpSessionClient(
            URI origin,
            String issuerHost,
            String serviceClientId,
            String serviceSecret,
            String applicationClientUuid,
            Clock clock,
            Transport transport) {
        this.origin = Objects.requireNonNull(origin);
        // Production configuration pins both addresses; the transport sets proxy metadata.
        if (issuerHost == null
                || issuerHost.isBlank()
                || !validPathSegment(serviceClientId)
                || serviceSecret == null
                || serviceSecret.isBlank()
                || !validPathSegment(applicationClientUuid)) {
            throw new IllegalArgumentException("Invalid identity session source configuration");
        }
        this.authorization =
                "Basic "
                        + Base64.getEncoder()
                                .encodeToString(
                                        (encode(serviceClientId) + ":" + encode(serviceSecret))
                                                .getBytes(StandardCharsets.US_ASCII));
        this.applicationClientUuid = applicationClientUuid;
        this.clock = Objects.requireNonNull(clock);
        this.transport = Objects.requireNonNull(transport);
    }

    @Override
    public DirectoryUser directoryUser(String subject, String email) {
        if (!validPathSegment(subject) || email == null || email.isBlank()) {
            throw new IllegalArgumentException("Invalid directory target");
        }
        // Both metadata reads are bound to the same linked identity and read-only service token.
        String token = bearer();
        JsonNode user = transport.request(origin.resolve(USERS + subject), token, null);
        if (user == null
                || !user.isObject()
                || !subject.equals(user.path("id").asString(""))
                || !user.path("id").isString()
                || !user.path("enabled").isBoolean()
                || !user.path("emailVerified").isBoolean()
                || !user.path("emailVerified").asBoolean()
                || !user.path("email").isString()
                || !email.equals(Account.normalizeEmail(user.path("email").asString()))
                || user.path("serviceAccountClientId").isString()) {
            throw new IllegalStateException("Directory target unavailable");
        }
        JsonNode mappings =
                transport.request(
                        origin.resolve(
                                USERS
                                        + subject
                                        + "/role-mappings/clients/"
                                        + applicationClientUuid
                                        + "/composite"),
                        token,
                        null);
        return new DirectoryUser(
                user.path("enabled").asBoolean(),
                KeycloakRoleResponse.directoryRoles(mappings, applicationClientUuid));
    }

    @Override
    public boolean userEnabled(String subject) {
        if (!validPathSegment(subject))
            throw new IllegalArgumentException("Invalid user identifier");
        JsonNode result = transport.request(origin.resolve(USERS + subject), bearer(), null);
        return KeycloakSessionResponse.userEnabled(result, subject);
    }

    @Override
    public boolean clientSessionActive(String subject, String sessionId, String clientId) {
        if (!validPathSegment(subject))
            throw new IllegalArgumentException("Invalid user identifier");
        JsonNode result =
                transport.request(origin.resolve(USERS + subject + "/sessions"), bearer(), null);
        return KeycloakSessionResponse.active(
                result, subject, sessionId, clientId, applicationClientUuid, clock.instant());
    }

    @Override
    public Set<AppRole> clientRoles(String subject, String clientId) {
        if (!validPathSegment(subject) || !"jausi".equals(clientId)) {
            throw new IllegalArgumentException("Invalid client role mapping request");
        }
        JsonNode result =
                transport.request(
                        origin.resolve(
                                USERS
                                        + subject
                                        + "/role-mappings/clients/"
                                        + applicationClientUuid
                                        + "/composite"),
                        bearer(),
                        null);
        return KeycloakRoleResponse.roles(result, applicationClientUuid);
    }

    private String bearer() {
        JsonNode response =
                transport.request(
                        origin.resolve(TOKEN), authorization, "grant_type=client_credentials");
        if (response == null
                || !response.isObject()
                || !response.path("token_type").isString()
                || !"Bearer".equalsIgnoreCase(response.path("token_type").asString())
                || !response.path("access_token").isString()) {
            throw new IllegalStateException("Identity session source authentication unavailable");
        }
        String token = response.path("access_token").asString();
        if (token.length() > 16384 || !token.matches("[A-Za-z0-9._~+/-]+=*")) {
            throw new IllegalStateException("Identity session source authentication unavailable");
        }
        return "Bearer " + token;
    }

    private static boolean validPathSegment(String value) {
        // Jausi uses local Keycloak users (including brokered users), not federation storage IDs.
        return value != null && value.matches("[A-Za-z0-9_-]{1,255}");
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
