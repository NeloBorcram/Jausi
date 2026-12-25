package at.jausi.account;

import at.jausi.account.AdminIdentityMutation.TargetAuthority;
import at.jausi.account.AdminIdentityMutation.TargetState;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Objects;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * Staging-only, dormant target readback. A future adapter must supply the separate read-only
 * service token and bounded private transport, not either write-service credential.
 */
// https://www.keycloak.org/docs-api/latest/rest-api/
final class StagingAdminTargetAuthority implements TargetAuthority {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final URI ORIGIN = URI.create("http://staging-keycloak:8080");
    private static final String REALM = "/admin/realms/jausi/";
    private static final Pattern UUID =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    private static final Pattern SEGMENT = Pattern.compile("[A-Za-z0-9_-]{1,255}");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9._~+/-]+=*");

    private final URI origin;
    private final String issuer;
    private final AccountRepository accounts;
    private final String client;
    private final Supplier<String> readOnlyTokenSource;
    private final KeycloakHttpSessionClient.Transport transport;

    StagingAdminTargetAuthority(
            AccountRepository accounts,
            URI origin,
            String applicationClientUuid,
            Supplier<String> readOnlyTokenSource,
            KeycloakHttpSessionClient.Transport transport) {
        if (!ORIGIN.toString().equals(Objects.toString(origin, ""))
                || !validUuid(applicationClientUuid)) {
            throw new IllegalArgumentException("Invalid private administrative read configuration");
        }
        this.origin = ORIGIN;
        this.issuer = ISSUER;
        this.accounts = Objects.requireNonNull(accounts);
        client = applicationClientUuid;
        this.readOnlyTokenSource = Objects.requireNonNull(readOnlyTokenSource);
        this.transport = Objects.requireNonNull(transport);
    }

    StagingAdminTargetAuthority(
            AccountRepository accounts,
            IdentityDeployment deployment,
            String applicationClientUuid,
            Supplier<String> tokens,
            KeycloakHttpSessionClient.Transport transport) {
        if (!validUuid(applicationClientUuid)) throw new IllegalArgumentException("Invalid client");
        this.origin = deployment.origin();
        this.issuer = deployment.issuer();
        this.accounts = Objects.requireNonNull(accounts);
        this.client = applicationClientUuid;
        this.readOnlyTokenSource = Objects.requireNonNull(tokens);
        this.transport = Objects.requireNonNull(transport);
    }

    String issuer() {
        return issuer;
    }

    @Override
    public TargetState read(long targetId) {
        try {
            AdminUserDirectoryCandidate local = target(targetId);
            String bearer = bearer();
            String path = REALM + "users/" + local.subject();
            JsonNode user = get(path, bearer);
            if (!verifiedUser(local, user)) throw unavailable();

            var roles =
                    KeycloakRoleResponse.directoryRoles(
                            get(path + "/role-mappings/clients/" + client + "/composite", bearer),
                            client);
            // Inspect both kinds of sessions even when online sessions remain. A malformed or
            // unrelated response must not be mistaken for an empty session listing.
            boolean noOnline = emptySessions(get(path + "/sessions", bearer), local.subject());
            boolean noOffline =
                    emptySessions(
                            get(path + "/offline-sessions/" + client, bearer), local.subject());
            if (!local.equals(target(targetId))) throw unavailable();

            return new TargetState(
                    targetId,
                    local.subject(),
                    digest(local.subject()),
                    user.path("enabled").asBoolean(),
                    roles,
                    noOnline && noOffline);
        } catch (RuntimeException failed) {
            // Neither provider identifiers nor read-only credentials may escape this boundary.
            throw unavailable();
        }
    }

    @Override
    public JsonNode roleDefinition(AppRole role) {
        try {
            if (role == null || role == AppRole.USER) throw unavailable();
            JsonNode value = get(REALM + "clients/" + client + "/roles/" + role.name(), bearer());
            if (value == null
                    || !value.isObject()
                    || !value.path("id").isString()
                    || !validUuid(value.path("id").asString())
                    || !matches(value.path("name"), role.name())
                    || !matches(value.path("containerId"), client)
                    || !value.path("clientRole").isBoolean()
                    || !value.path("clientRole").asBoolean()
                    || !value.path("composite").isBoolean()
                    || value.path("composite").asBoolean()) {
                throw unavailable();
            }
            return value;
        } catch (RuntimeException failed) {
            throw unavailable();
        }
    }

    private AdminUserDirectoryCandidate target(long id) {
        if (id <= 0) throw unavailable();
        AdminUserDirectoryCandidate local =
                accounts.adminTarget(id, issuer)
                        .orElseThrow(StagingAdminTargetAuthority::unavailable);
        if (local.accountId() != id
                || !validSegment(local.subject())
                || local.email() == null
                || local.email().isBlank()
                || !local.email().equals(Account.normalizeEmail(local.email()))) {
            throw unavailable();
        }
        return local;
    }

    private static boolean verifiedUser(AdminUserDirectoryCandidate local, JsonNode user) {
        if (user == null || !user.isObject()) return false;
        JsonNode serviceAccount = user.path("serviceAccountClientId");
        return matches(user.path("id"), local.subject())
                && user.path("emailVerified").isBoolean()
                && user.path("emailVerified").asBoolean()
                && user.path("email").isString()
                && local.email().equals(Account.normalizeEmail(user.path("email").asString()))
                && user.path("enabled").isBoolean()
                && (serviceAccount.isMissingNode() || serviceAccount.isNull());
    }

    private static boolean emptySessions(JsonNode sessions, String subject) {
        if (sessions == null || !sessions.isArray()) throw unavailable();
        var seen = new HashSet<String>();
        for (int i = 0; i < sessions.size(); i++) {
            JsonNode session = sessions.get(i);
            if (!session.isObject()
                    || !session.path("id").isString()
                    || !validSegment(session.path("id").asString())
                    || !seen.add(session.path("id").asString())
                    || !matches(session.path("userId"), subject)) {
                throw unavailable();
            }
        }
        return seen.isEmpty();
    }

    private JsonNode get(String path, String bearer) {
        return transport.request(origin.resolve(path), bearer, null);
    }

    private String bearer() {
        String token = readOnlyTokenSource.get();
        if (token == null || token.length() > 16384 || !TOKEN.matcher(token).matches()) {
            throw unavailable();
        }
        return "Bearer " + token;
    }

    private String digest(String subject) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(
                                            (issuer + "\n" + subject)
                                                    .getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException unavailable) {
            throw unavailable();
        }
    }

    private static boolean matches(JsonNode value, String expected) {
        return value.isString() && expected.equals(value.asString());
    }

    private static boolean validUuid(String value) {
        return value != null && UUID.matcher(value).matches();
    }

    private static boolean validSegment(String value) {
        return value != null && SEGMENT.matcher(value).matches();
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Administrative target state unavailable");
    }
}
