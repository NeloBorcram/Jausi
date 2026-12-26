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
import tools.jackson.databind.json.JsonMapper;

/**
 * Test the private client contract independently of HTTP implementation and service credentials. A
 * 204 acknowledges a request; it is not proof of mail delivery, user state or revoked sessions.
 */
class KeycloakSupportClientTest {
    private static final URI ORIGIN = URI.create("http://staging-keycloak:8080");
    private static final String SUBJECT = "synthetic-user_123";
    private static final String TOKEN = "not-a-real-test-token";
    private static final String USERS = "/admin/realms/jausi/users/" + SUBJECT;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private record Request(URI uri, String method, String authorization, String jsonBody) {}

    private static KeycloakSupportClient client(
            Supplier<String> tokenSource, KeycloakSupportClient.Transport transport) {
        return new KeycloakSupportClient(ORIGIN, tokenSource, transport);
    }

    private static List<Consumer<KeycloakSupportClient>> actions() {
        return List.of(
                c -> c.setEnabled(SUBJECT, false),
                c -> c.setEnabled(SUBJECT, true),
                c -> c.sendVerificationEmail(SUBJECT),
                c -> c.sendPasswordResetEmail(SUBJECT),
                c -> c.logoutAllSessions(SUBJECT));
    }

    @Test
    void allOperationsUseOnlyTheirExactPrivateUserPathsMethodsAndBodies() {
        List<Request> requests = new ArrayList<>();
        var client =
                client(
                        () -> TOKEN,
                        (endpoint, method, authorization, body) -> {
                            requests.add(new Request(endpoint, method, authorization, body));
                            return 204;
                        });

        actions().forEach(action -> action.accept(client));

        assertThat(requests).hasSize(5);
        assertThat(requests)
                .allSatisfy(r -> {
                    assertThat(r.uri().getScheme()).isEqualTo("http");
                    assertThat(r.uri().getRawAuthority()).isEqualTo("staging-keycloak:8080");
                    assertThat(r.uri().getRawQuery()).isNull();
                    assertThat(r.uri().getRawFragment()).isNull();
                    assertThat(r.uri().getRawUserInfo()).isNull();
                    assertThat(r.authorization()).isEqualTo("Bearer " + TOKEN);
                });
        assertThat(requests)
                .extracting(Request::method)
                .containsExactly("PUT", "PUT", "PUT", "PUT", "POST");
        assertThat(requests)
                .extracting(r -> r.uri().getRawPath())
                .containsExactly(
                        USERS,
                        USERS,
                        USERS + "/send-verify-email",
                        USERS + "/execute-actions-email",
                        USERS + "/logout");

        assertThat(JSON.readTree(requests.get(0).jsonBody()))
                .isEqualTo(JSON.readTree("{\"enabled\":false}"));
        assertThat(JSON.readTree(requests.get(1).jsonBody()))
                .isEqualTo(JSON.readTree("{\"enabled\":true}"));
        assertThat(requests.get(2).jsonBody()).isNull();
        assertThat(JSON.readTree(requests.get(3).jsonBody()))
                .isEqualTo(JSON.readTree("[\"UPDATE_PASSWORD\"]"));
        assertThat(requests.get(4).jsonBody()).isNull();
    }

    @Test
    void hostedSupportCredentialUsesOnlyItsOwnEnvironmentGateway() {
        var staging = IdentityDeployment.staging();
        var production =
                IdentityDeployment.approved(
                                "PRODUCTION",
                                "https://auth.jausi.at/realms/jausi",
                                false,
                                true)
                        .orElseThrow();
        for (var deployment : List.of(staging, production)) {
            List<Request> requests = new ArrayList<>();
            var client =
                    new KeycloakSupportClient(
                            deployment,
                            () -> TOKEN,
                            (uri, method, bearer, body) -> {
                                requests.add(new Request(uri, method, bearer, body));
                                return 204;
                            },
                            true);
            client.setEnabled(SUBJECT, true);
            client.logoutAllSessions(SUBJECT);
            assertThat(requests).hasSize(2);
            String expected =
                    deployment == staging
                            ? "staging-admin-support:8080"
                            : "production-admin-support:8080";
            assertThat(requests)
                    .allSatisfy(r -> {
                        assertThat(r.uri().getRawAuthority()).isEqualTo(expected);
                        assertThat(r.authorization()).isEqualTo("Bearer " + TOKEN);
                    });
        }
    }

    @Test
    void tokenSourceIsConsultedOncePerOperationAndTheTokenIsNotCached() {
        AtomicInteger tokens = new AtomicInteger();
        List<String> authorization = new ArrayList<>();
        var client =
                client(
                        () -> "synthetic-token-" + tokens.incrementAndGet(),
                        (endpoint, method, bearer, body) -> {
                            authorization.add(bearer);
                            return 204;
                        });
        actions().forEach(action -> action.accept(client));
        assertThat(tokens.get()).isEqualTo(5);
        assertThat(authorization)
                .containsExactly(
                        "Bearer synthetic-token-1",
                        "Bearer synthetic-token-2",
                        "Bearer synthetic-token-3",
                        "Bearer synthetic-token-4",
                        "Bearer synthetic-token-5");
    }

    @Test
    void arbitraryAndProductionOriginsRejectedBeforeAnyCredentialOrTransportUse() {
        AtomicInteger tokenCalls = new AtomicInteger();
        AtomicInteger networkCalls = new AtomicInteger();
        for (String invalid :
                List.of(
                        "http://production-keycloak:8080",
                        "https://auth-staging.jausi.at",
                        "https://localhost:8080",
                        "http://other-service:8080",
                        "http://staging-keycloak:8081",
                        "http://staging-keycloak",
                        "http://staging-keycloak:8080/base",
                        "http://staging-keycloak:8080?realm=master",
                        "http://staging-keycloak:8080#different",
                        "http://test@staging-keycloak:8080",
                        "http://staging-keycloak.attacker.invalid:8080",
                        "/admin/realms/jausi",
                        "http://staging-keycloak:8080/../master")) {
            assertThatThrownBy(() ->
                            new KeycloakSupportClient(
                                    URI.create(invalid),
                                    () -> {
                                        tokenCalls.incrementAndGet();
                                        return TOKEN;
                                    },
                                    (endpoint, method, auth, body) -> {
                                        networkCalls.incrementAndGet();
                                        return 204;
                                    }))
                    .isInstanceOf(RuntimeException.class);
        }
        assertThat(tokenCalls.get()).isZero();
        assertThat(networkCalls.get()).isZero();
    }

    @Test
    void invalidSubjectNeverUsesCredentialsOrCallsTransportForAnyAction() {
        AtomicInteger tokenCalls = new AtomicInteger();
        AtomicInteger networkCalls = new AtomicInteger();
        var client =
                client(
                        () -> {
                            tokenCalls.incrementAndGet();
                            return TOKEN;
                        },
                        (endpoint, method, auth, body) -> {
                            networkCalls.incrementAndGet();
                            return 204;
                        });
        for (String subject :
                Arrays.asList(
                        null,
                        "",
                        " ",
                        ".",
                        "..",
                        "../other",
                        "a/b",
                        "a\\b",
                        "a%2fb",
                        "a?b",
                        "a#b",
                        "a\r\nb",
                        "https://other.invalid",
                        "user@example.invalid",
                        " a",
                        "a ",
                        "a".repeat(256))) {
            for (Runnable action :
                    List.<Runnable>of(
                            () -> client.setEnabled(subject, false),
                            () -> client.setEnabled(subject, true),
                            () -> client.sendVerificationEmail(subject),
                            () -> client.sendPasswordResetEmail(subject),
                            () -> client.logoutAllSessions(subject))) {
                assertThatThrownBy(action::run).isInstanceOf(RuntimeException.class);
            }
        }
        assertThat(tokenCalls.get()).isZero();
        assertThat(networkCalls.get()).isZero();
    }

    @Test
    void invalidOrUnboundedTokensNeverReachTransport() {
        AtomicInteger networkCalls = new AtomicInteger();
        for (String token :
                Arrays.asList(
                        null,
                        "",
                        " ",
                        "Bearer already-prefixed",
                        "token with spaces",
                        "token\r\nInjected: value",
                        "token:unexpected",
                        "token=invalid",
                        "a".repeat(16385))) {
            var client =
                    client(
                            () -> token,
                            (endpoint, method, auth, body) -> {
                                networkCalls.incrementAndGet();
                                return 204;
                            });
            for (var action : actions()) {
                assertThatThrownBy(() -> action.accept(client))
                        .isInstanceOf(RuntimeException.class);
            }
        }
        assertThat(networkCalls.get()).isZero();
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
                                (endpoint, method, auth, body) -> {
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
    void transportFailuresAreNotRetriedOrExposed() {
        String sensitive = "synthetic-secret, synthetic-subject, synthetic-response-body";
        for (var action : actions()) {
            AtomicInteger calls = new AtomicInteger();
            var client =
                    client(
                            () -> TOKEN,
                            (uri, method, auth, body) -> {
                                calls.incrementAndGet();
                                throw new IllegalStateException(sensitive);
                            });
            assertThatThrownBy(() -> action.accept(client))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageNotContaining(sensitive)
                    .hasNoCause();
            assertThat(calls.get()).isEqualTo(1);
        }
    }

    @Test
    void credentialSourceFailureNeverTriggersNetworkAndDoesNotExposeDetails() {
        AtomicInteger tokens = new AtomicInteger();
        AtomicInteger calls = new AtomicInteger();
        var client =
                client(
                        () -> {
                            tokens.incrementAndGet();
                            throw new IllegalStateException("synthetic-secret-details");
                        },
                        (uri, method, auth, body) -> {
                            calls.incrementAndGet();
                            return 204;
                        });
        for (var action : actions()) {
            assertThatThrownBy(() -> action.accept(client))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageNotContaining("synthetic-secret-details")
                    .hasNoCause();
        }
        assertThat(tokens.get()).isEqualTo(5);
        assertThat(calls.get()).isZero();
    }
}
