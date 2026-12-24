package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Independent contract for the dormant direct client-role mutation boundary. A successful response
 * is only an acknowledgement. Caller owns authorization, fresh authoritative role lookup, durable
 * intent, effective-role verification, last-owner protection and session invalidation.
 */
class KeycloakRoleWriteClientTest {
    private static final URI ORIGIN = URI.create("http://staging-keycloak:8080");
    private static final String CLIENT = "11111111-2222-4333-8444-555555555555";
    private static final String ROLE_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    private static final String SUBJECT = "synthetic-user_123";
    private static final String TOKEN = "synthetic-role-token";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final List<AppRole> MUTABLE_ROLES =
            List.of(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR, AppRole.DEV);

    private record Request(URI uri, String method, String authorization, String jsonBody) {}

    private static KeycloakRoleWriteClient client(
            Supplier<String> tokenSource, KeycloakRoleWriteClient.Transport transport) {
        return new KeycloakRoleWriteClient(ORIGIN, CLIENT, tokenSource, transport);
    }

    private static String definitionText(AppRole role) {
        return """
        {"id":"%s","name":"%s","containerId":"%s","clientRole":true,"composite":false,
         "description":"discard this metadata","attributes":{"note":["discard this too"]}}
        """
                .formatted(ROLE_ID, role.name(), CLIENT);
    }

    private static JsonNode definition(AppRole role) {
        return JSON.readTree(definitionText(role));
    }

    private static List<Consumer<KeycloakRoleWriteClient>> actions() {
        return List.of(
                client -> client.grant(SUBJECT, AppRole.ADMIN, definition(AppRole.ADMIN)),
                client -> client.revoke(SUBJECT, AppRole.ADMIN, definition(AppRole.ADMIN)));
    }

    @Test
    void directGrantAndRevocationUseOnlyTheExactJausiClientMappingAndOneRole() {
        List<Request> requests = new ArrayList<>();
        var client =
                client(
                        () -> TOKEN,
                        (endpoint, method, bearer, body) -> {
                            requests.add(new Request(endpoint, method, bearer, body));
                            return 204;
                        });
        for (AppRole role : MUTABLE_ROLES) {
            client.grant(SUBJECT, role, definition(role));
            client.revoke(SUBJECT, role, definition(role));
        }
        URI exact =
                ORIGIN.resolve(
                        "/admin/realms/jausi/users/"
                                + SUBJECT
                                + "/role-mappings/clients/"
                                + CLIENT);
        assertThat(requests).hasSize(8);
        assertThat(requests)
                .allSatisfy(r -> {
                    assertThat(r.uri()).isEqualTo(exact);
                    assertThat(r.uri().getRawQuery()).isNull();
                    assertThat(r.uri().getRawFragment()).isNull();
                    assertThat(r.uri().getRawUserInfo()).isNull();
                    assertThat(r.authorization()).isEqualTo("Bearer " + TOKEN);
                });
        assertThat(requests)
                .extracting(Request::method)
                .containsExactly(
                        "POST", "DELETE", "POST", "DELETE", "POST", "DELETE", "POST", "DELETE");
        for (int i = 0; i < MUTABLE_ROLES.size(); i++) {
            AppRole role = MUTABLE_ROLES.get(i);
            JsonNode expected =
                    JSON.readTree(
                            "[{\"id\":\"%s\",\"name\":\"%s\"}]".formatted(ROLE_ID, role.name()));
            assertThat(JSON.readTree(requests.get(i * 2).jsonBody())).isEqualTo(expected);
            assertThat(JSON.readTree(requests.get(i * 2 + 1).jsonBody())).isEqualTo(expected);
        }
    }

    @Test
    void invalidOriginOrClientUuidNeverObtainsCredentialsOrCallsTransport() {
        AtomicInteger tokens = new AtomicInteger();
        AtomicInteger requests = new AtomicInteger();
        Supplier<String> tokenSource =
                () -> {
                    tokens.incrementAndGet();
                    return TOKEN;
                };
        KeycloakRoleWriteClient.Transport transport =
                (uri, method, bearer, body) -> {
                    requests.incrementAndGet();
                    return 204;
                };
        for (String invalid :
                List.of(
                        "http://production-keycloak:8080",
                        "https://auth-staging.jausi.at",
                        "http://other-service:8080",
                        "http://staging-keycloak:8081",
                        "http://staging-keycloak:8080/base",
                        "http://staging-keycloak:8080?realm=master",
                        "http://staging-keycloak:8080#different",
                        "http://user@staging-keycloak:8080",
                        "http://staging-keycloak.attacker.invalid:8080")) {
            assertThatThrownBy(() ->
                            new KeycloakRoleWriteClient(
                                    URI.create(invalid), CLIENT, tokenSource, transport))
                    .isInstanceOf(RuntimeException.class);
        }
        for (String invalid :
                Arrays.asList(
                        null,
                        "",
                        "jausi",
                        "realm-management",
                        "other-client",
                        "1-1-1-1-1",
                        "11111111-2222-4333-8444-55555555555",
                        CLIENT + "/composite",
                        CLIENT + "%2f",
                        CLIENT + "?x=y",
                        " " + CLIENT,
                        CLIENT + "\n")) {
            assertThatThrownBy(() ->
                            new KeycloakRoleWriteClient(ORIGIN, invalid, tokenSource, transport))
                    .isInstanceOf(RuntimeException.class);
        }
        assertThat(tokens.get()).isZero();
        assertThat(requests.get()).isZero();
    }

    @Test
    void invalidSubjectNeverReachesTokenSourceOrTransport() {
        AtomicInteger tokens = new AtomicInteger();
        AtomicInteger calls = new AtomicInteger();
        var client =
                client(
                        () -> {
                            tokens.incrementAndGet();
                            return TOKEN;
                        },
                        (uri, method, bearer, body) -> {
                            calls.incrementAndGet();
                            return 204;
                        });
        for (String subject :
                Arrays.asList(
                        null,
                        "",
                        " ",
                        ".",
                        "..",
                        "a/b",
                        "a\\b",
                        "a%2fb",
                        "a?b",
                        "a#b",
                        "a\r\nb",
                        "https://evil.invalid",
                        "synthetic@example.invalid",
                        " a",
                        "a ",
                        "a".repeat(256))) {
            var definition = definition(AppRole.ADMIN);
            assertThatThrownBy(() -> client.grant(subject, AppRole.ADMIN, definition))
                    .isInstanceOf(RuntimeException.class);
            assertThatThrownBy(() -> client.revoke(subject, AppRole.ADMIN, definition))
                    .isInstanceOf(RuntimeException.class);
        }
        assertThat(tokens.get()).isZero();
        assertThat(calls.get()).isZero();
    }

    @Test
    void userRoleNullRoleAndMismatchedRoleDefinitionAreNotWritable() {
        AtomicInteger tokens = new AtomicInteger();
        AtomicInteger calls = new AtomicInteger();
        var client =
                client(
                        () -> {
                            tokens.incrementAndGet();
                            return TOKEN;
                        },
                        (uri, method, bearer, body) -> {
                            calls.incrementAndGet();
                            return 204;
                        });
        assertThatThrownBy(() -> client.grant(SUBJECT, AppRole.USER, definition(AppRole.USER)))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> client.revoke(SUBJECT, AppRole.USER, definition(AppRole.USER)))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> client.grant(SUBJECT, null, definition(AppRole.ADMIN)))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> client.revoke(SUBJECT, null, definition(AppRole.ADMIN)))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> client.grant(SUBJECT, AppRole.ADMIN, definition(AppRole.OWNER)))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> client.revoke(SUBJECT, AppRole.OWNER, definition(AppRole.ADMIN)))
                .isInstanceOf(RuntimeException.class);
        assertThat(tokens.get()).isZero();
        assertThat(calls.get()).isZero();
    }

    @Test
    void malformedOrUntrustedRoleRepresentationsNeverReachCredentialsOrTransport() {
        AtomicInteger tokens = new AtomicInteger();
        AtomicInteger calls = new AtomicInteger();
        var client =
                client(
                        () -> {
                            tokens.incrementAndGet();
                            return TOKEN;
                        },
                        (uri, method, bearer, body) -> {
                            calls.incrementAndGet();
                            return 204;
                        });
        String valid = definitionText(AppRole.ADMIN);
        var invalidDefinitions =
                Arrays.asList(
                        null,
                        JSON.readTree("null"),
                        JSON.readTree("[]"),
                        JSON.readTree("{}"),
                        JSON.readTree("true"),
                        JSON.readTree("1"),
                        JSON.readTree("\"ADMIN\""),
                        JSON.readTree(valid.replace(ROLE_ID, "")),
                        JSON.readTree(valid.replace(ROLE_ID, "not-a-uuid")),
                        JSON.readTree(valid.replace(ROLE_ID, "1-1-1-1-1")),
                        JSON.readTree(valid.replace(ROLE_ID, ROLE_ID + "/composite")),
                        JSON.readTree(valid.replace("\"" + ROLE_ID + "\"", "123")),
                        JSON.readTree(valid.replace("\"id\":\"" + ROLE_ID + "\",", "")),
                        JSON.readTree(
                                valid.replace(CLIENT, "11111111-2222-4333-8444-555555555556")),
                        JSON.readTree(valid.replace("\"containerId\":\"" + CLIENT + "\",", "")),
                        JSON.readTree(valid.replace("\"" + CLIENT + "\"", "123")),
                        JSON.readTree(valid.replace("\"clientRole\":true", "\"clientRole\":false")),
                        JSON.readTree(
                                valid.replace("\"clientRole\":true", "\"clientRole\":\"true\"")),
                        JSON.readTree(valid.replace("\"clientRole\":true", "\"clientRole\":null")),
                        JSON.readTree(valid.replace("\"clientRole\":true,", "")),
                        JSON.readTree(valid.replace("\"composite\":false", "\"composite\":true")),
                        JSON.readTree(
                                valid.replace("\"composite\":false", "\"composite\":\"false\"")),
                        JSON.readTree(valid.replace("\"composite\":false", "\"composite\":null")),
                        JSON.readTree(valid.replace(",\"composite\":false", "")),
                        JSON.readTree(
                                valid.replace("\"name\":\"ADMIN\"", "\"name\":\"realm-admin\"")),
                        JSON.readTree(valid.replace("\"name\":\"ADMIN\"", "\"name\":\"admin\"")),
                        JSON.readTree(valid.replace("\"name\":\"ADMIN\"", "\"name\":123")),
                        JSON.readTree(valid.replace("\"name\":\"ADMIN\",", "")));
        for (JsonNode definition : invalidDefinitions) {
            assertThatThrownBy(() -> client.grant(SUBJECT, AppRole.ADMIN, definition))
                    .isInstanceOf(RuntimeException.class);
            assertThatThrownBy(() -> client.revoke(SUBJECT, AppRole.ADMIN, definition))
                    .isInstanceOf(RuntimeException.class);
        }
        assertThat(tokens.get()).isZero();
        assertThat(calls.get()).isZero();
    }

    @Test
    void eachActionUsesOneFreshRoleServiceToken() {
        AtomicInteger tokens = new AtomicInteger();
        List<String> authorization = new ArrayList<>();
        var client =
                client(
                        () -> "synthetic-role-token-" + tokens.incrementAndGet(),
                        (uri, method, auth, body) -> {
                            authorization.add(auth);
                            return 204;
                        });
        actions().forEach(action -> action.accept(client));
        assertThat(tokens.get()).isEqualTo(2);
        assertThat(authorization)
                .containsExactly("Bearer synthetic-role-token-1", "Bearer synthetic-role-token-2");
    }

    @Test
    void invalidTokenBlocksBothGrantAndRevocation() {
        AtomicInteger calls = new AtomicInteger();
        for (String token :
                Arrays.asList(
                        null,
                        "",
                        " ",
                        "Bearer synthetic",
                        "token with spaces",
                        "synthetic\r\nAuthorization: other",
                        "token:unexpected",
                        "token=invalid",
                        "a".repeat(16385))) {
            var client =
                    client(
                            () -> token,
                            (uri, method, auth, body) -> {
                                calls.incrementAndGet();
                                return 204;
                            });
            for (var action : actions()) {
                assertThatThrownBy(() -> action.accept(client))
                        .isInstanceOf(RuntimeException.class);
            }
        }
        assertThat(calls.get()).isZero();
    }

    @Test
    void only204AcknowledgesAndNoStatusCausesAnAutomaticRetry() {
        for (int status :
                List.of(
                        200, 201, 202, 205, 206, 301, 302, 307, 308, 400, 401, 403, 404, 409, 429,
                        500, 503)) {
            for (var action : actions()) {
                AtomicInteger tokens = new AtomicInteger();
                AtomicInteger calls = new AtomicInteger();
                var client =
                        client(
                                () -> {
                                    tokens.incrementAndGet();
                                    return TOKEN;
                                },
                                (uri, method, auth, body) -> {
                                    calls.incrementAndGet();
                                    return status;
                                });

                assertThatThrownBy(() -> action.accept(client))
                        .isInstanceOf(IllegalStateException.class);
                assertThat(tokens.get()).isEqualTo(1);
                assertThat(calls.get()).isEqualTo(1);
            }
        }
    }

    @Test
    void ambiguousTransportAndCredentialFailuresAreSanitizedAndNotRetried() {
        for (var action : actions()) {
            AtomicInteger calls = new AtomicInteger();
            var failingTransport =
                    client(
                            () -> TOKEN,
                            (uri, method, auth, body) -> {
                                calls.incrementAndGet();
                                throw new IllegalStateException(
                                        "synthetic-provider-response-secret");
                            });
            assertThatThrownBy(() -> action.accept(failingTransport))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageNotContaining("synthetic-provider-response-secret")
                    .hasNoCause();
            assertThat(calls.get()).isEqualTo(1);

            AtomicInteger tokens = new AtomicInteger();
            var failingToken =
                    client(
                            () -> {
                                tokens.incrementAndGet();
                                throw new IllegalStateException("synthetic-credential-secret");
                            },
                            (uri, method, auth, body) -> {
                                calls.incrementAndGet();
                                return 204;
                            });
            assertThatThrownBy(() -> action.accept(failingToken))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageNotContaining("synthetic-credential-secret")
                    .hasNoCause();
            assertThat(tokens.get()).isEqualTo(1);
            assertThat(calls.get()).isEqualTo(1);
        }
    }
}
