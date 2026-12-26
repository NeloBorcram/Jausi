package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import tools.jackson.databind.json.JsonMapper;

/** Use real private-reader parsing against fake Keycloak JSON; no recipient data goes online. */
class KeycloakVerifiedBetaRecipientTest {
    private static final long ACCOUNT = 83L;
    private static final String EMAIL = "beta@example.test";
    private static final String ISSUER = "https://auth.jausi.at/realms/jausi";
    private static final String SUBJECT = "test-subject";
    private static final String VALID =
            """
            {"id":"test-subject","email":"beta@example.test","enabled":true,"emailVerified":true}
            """;
    private final AccountRepository accounts = mock(AccountRepository.class);

    @SuppressWarnings("unchecked")
    private final ObjectProvider<KeycloakSessionClient> provider = mock(ObjectProvider.class);

    private final AdminUserDirectoryCandidate local =
            new AdminUserDirectoryCandidate(ACCOUNT, EMAIL, SUBJECT);
    private final JsonMapper json = JsonMapper.builder().build();
    private final List<String> paths = new ArrayList<>();

    @BeforeEach
    void configure() {
        when(accounts.adminTarget(ACCOUNT, ISSUER)).thenReturn(Optional.of(local));
    }

    @Test
    void returnsOnlyCurrentlyVerifiedEnabledLinkedEmail() {
        var resolver = resolver(VALID);
        assertThat(resolver.find(ACCOUNT)).contains(EMAIL);
        assertThat(paths)
                .containsExactly(
                        "/realms/jausi/protocol/openid-connect/token",
                        "/admin/realms/jausi/users/test-subject",
                        "/admin/realms/jausi/users/test-subject/role-mappings/clients/test-client-uuid/composite");
    }

    @Test
    void rejectsUnverifiedCoercedVerificationDisabledWrongEmailOrSubjectAndServiceAccounts() {
        for (String invalid :
                List.of(
                        VALID.replace("\"emailVerified\":true", "\"emailVerified\":false"),
                        VALID.replace("\"emailVerified\":true", "\"emailVerified\":\"true\""),
                        VALID.replace("\"enabled\":true", "\"enabled\":false"),
                        VALID.replace(EMAIL, "different@example.test"),
                        VALID.replace(SUBJECT, "another-subject"),
                        VALID.replace("}", ",\"serviceAccountClientId\":\"test-service\"}"))) {
            assertThat(resolver(invalid).find(ACCOUNT)).isEmpty();
        }
    }

    @Test
    void skipsUnlinkedLocalAccountAndLinkChangedDuringVerification() {
        var resolver = resolver(VALID);
        when(accounts.adminTarget(ACCOUNT, ISSUER)).thenReturn(Optional.empty());
        assertThat(resolver.find(ACCOUNT)).isEmpty();
        assertThat(paths).isEmpty();

        when(accounts.adminTarget(ACCOUNT, ISSUER))
                .thenReturn(
                        Optional.of(local),
                        Optional.of(
                                new AdminUserDirectoryCandidate(
                                        ACCOUNT, "other@example.test", SUBJECT)));
        assertThat(resolver.find(ACCOUNT)).isEmpty();
    }

    @Test
    void failsClosedForUnavailablePrivateReaderAndUnapprovedIssuer() {
        assertThat(new KeycloakVerifiedBetaRecipient(accounts, provider, ISSUER).find(ACCOUNT))
                .isEmpty();
        assertThat(
                        new KeycloakVerifiedBetaRecipient(
                                        accounts, provider, "https://evil.example/realms/jausi")
                                .find(ACCOUNT))
                .isEmpty();
        verifyNoInteractions(accounts);
    }

    private KeycloakVerifiedBetaRecipient resolver(String user) {
        var client =
                new KeycloakHttpSessionClient(
                        URI.create("http://keycloak.test:8080"),
                        "auth.example.test",
                        "read-client",
                        "synthetic-secret",
                        "test-client-uuid",
                        Clock.systemUTC(),
                        (endpoint, authorization, form) -> {
                            paths.add(endpoint.getPath());
                            if (form != null) {
                                assertThat(authorization).startsWith("Basic ");
                                return json.readTree(
                                        "{\"access_token\":\"test-token\",\"token_type\":\"Bearer\"}");
                            }
                            assertThat(authorization).isEqualTo("Bearer test-token");
                            return json.readTree(
                                    endpoint.getPath().endsWith("/composite") ? "[]" : user);
                        });
        when(provider.getIfAvailable()).thenReturn(client);
        return new KeycloakVerifiedBetaRecipient(accounts, provider, ISSUER);
    }
}
