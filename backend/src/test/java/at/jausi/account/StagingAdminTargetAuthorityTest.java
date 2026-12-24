package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.any;
import static org.mockito.Mockito.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class StagingAdminTargetAuthorityTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final URI ORIGIN = URI.create("http://staging-keycloak:8080");
    private static final String CLIENT = "11111111-2222-4333-8444-555555555555";
    private static final String SUBJECT = "synthetic-user";
    private static final String USER_PATH = "/admin/realms/jausi/users/" + SUBJECT;
    private static final String ROLE_PATH =
            USER_PATH + "/role-mappings/clients/" + CLIENT + "/composite";
    private static final String OFFLINE_PATH = USER_PATH + "/offline-sessions/" + CLIENT;
    private static final String DEFINITION_PATH =
            "/admin/realms/jausi/clients/" + CLIENT + "/roles/ADMIN";
    private static final String EMAIL = "first@example.org";
    private static final AdminUserDirectoryCandidate TARGET =
            new AdminUserDirectoryCandidate(2, EMAIL, SUBJECT);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String USER =
            """
            {"id":"synthetic-user","email":"first@example.org","emailVerified":true,"enabled":false}
            """;
    private static final String DEFINITION =
            """
            {"id":"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee","name":"ADMIN","clientRole":true,
             "containerId":"11111111-2222-4333-8444-555555555555","composite":false}
            """;

    private final AccountRepository accounts = mock(AccountRepository.class);
    private final KeycloakHttpSessionClient.Transport transport =
            mock(KeycloakHttpSessionClient.Transport.class);

    @SuppressWarnings("unchecked")
    private final Supplier<String> readOnlyToken = mock(Supplier.class);

    private final StagingAdminTargetAuthority authority =
            new StagingAdminTargetAuthority(accounts, ORIGIN, CLIENT, readOnlyToken, transport);

    @Test
    void boundTargetUsesDatabaseIdentityAndFreshReadOnlyProviderState() throws Exception {
        ready();
        when(transport.request(
                        eq(ORIGIN.resolve(ROLE_PATH)), eq("Bearer synthetic-token"), eq(null)))
                .thenReturn(JSON.readTree("[" + DEFINITION + "]"));
        var result = authority.read(2);
        assertEquals(2, result.targetId());
        assertEquals(SUBJECT, result.subject());
        assertEquals(
                HexFormat.of()
                        .formatHex(
                                MessageDigest.getInstance("SHA-256")
                                        .digest(
                                                (ISSUER + "\n" + SUBJECT)
                                                        .getBytes(StandardCharsets.UTF_8))),
                result.bindingDigest());
        assertFalse(result.enabled());
        assertEquals(Set.of(AppRole.USER, AppRole.ADMIN), result.roles());
        assertTrue(result.noActiveSessions());
        assertEquals("TargetState[redacted]", result.toString());
        verify(accounts, times(2)).adminTarget(2, ISSUER);
        verify(readOnlyToken).get();
        verify(transport).request(ORIGIN.resolve(USER_PATH), "Bearer synthetic-token", null);
        verify(transport).request(ORIGIN.resolve(ROLE_PATH), "Bearer synthetic-token", null);
        verify(transport)
                .request(ORIGIN.resolve(USER_PATH + "/sessions"), "Bearer synthetic-token", null);
        verify(transport).request(ORIGIN.resolve(OFFLINE_PATH), "Bearer synthetic-token", null);
    }

    @Test
    void neverReadsProviderForMissingInvalidOrUnlinkedLocalTarget() {
        when(accounts.adminTarget(2, ISSUER)).thenReturn(Optional.empty());
        assertUnavailable(() -> authority.read(2));
        when(accounts.adminTarget(2, ISSUER))
                .thenReturn(Optional.of(new AdminUserDirectoryCandidate(2, EMAIL, "../other")));
        assertUnavailable(() -> authority.read(2));
        when(accounts.adminTarget(2, ISSUER))
                .thenReturn(Optional.of(new AdminUserDirectoryCandidate(3, EMAIL, SUBJECT)));
        assertUnavailable(() -> authority.read(2));
        assertUnavailable(() -> authority.read(0));
        verifyNoInteractions(readOnlyToken, transport);
    }

    @Test
    void rejectsWrongIdentityUnverifiedEmailServiceAccountsAndCoercibleBooleans() {
        ready();
        for (String invalid :
                new String[] {
                    USER.replace(SUBJECT, "other"),
                    USER.replace(EMAIL, "other@example.org"),
                    USER.replace("true", "false"),
                    USER.replace("false", "\"false\""),
                    USER.replace("}", ",\"serviceAccountClientId\":\"other\"}"),
                    USER.replace("}", ",\"serviceAccountClientId\":true}")
                }) {
            stub(USER_PATH, invalid);
            assertUnavailable(() -> authority.read(2));
        }
    }

    @Test
    void rejectsUnknownOrMalformedEffectiveRolesAndChangedLocalBinding() {
        ready();
        for (String invalid :
                new String[] {
                    "{}",
                    "[" + DEFINITION.replace("ADMIN", "other") + "]",
                    "[" + DEFINITION.replace(CLIENT, "other") + "]",
                    "[" + DEFINITION + "," + DEFINITION + "]"
                }) {
            stub(ROLE_PATH, invalid);
            assertUnavailable(() -> authority.read(2));
        }
        stub(ROLE_PATH, "[]");
        when(accounts.adminTarget(2, ISSUER)).thenReturn(Optional.of(TARGET), Optional.empty());
        assertUnavailable(() -> authority.read(2));
    }

    @Test
    void onlineAndOfflineSessionsMustBothBeEmptyAndBound() {
        ready();
        String session =
                """
                [{"id":"synthetic-session","userId":"synthetic-user"}]
                """;
        stub(USER_PATH + "/sessions", session);
        assertFalse(authority.read(2).noActiveSessions());
        stub(USER_PATH + "/sessions", "[]");
        stub(OFFLINE_PATH, session);
        assertFalse(authority.read(2).noActiveSessions());
        stub(OFFLINE_PATH, "[]");
        assertTrue(authority.read(2).noActiveSessions());
        stub(OFFLINE_PATH, session.replace(SUBJECT, "other"));
        assertUnavailable(() -> authority.read(2));
        stub(OFFLINE_PATH, "{}");
        assertUnavailable(() -> authority.read(2));
        stub(OFFLINE_PATH, "[{\"id\":\"synthetic-session\"}]");
        assertUnavailable(() -> authority.read(2));
        verify(readOnlyToken, times(6)).get();
    }

    @Test
    void freshRoleDefinitionMustBeExactNonCompositeApplicationClientRole() {
        ready();
        stub(DEFINITION_PATH, DEFINITION);
        assertEquals(JSON.readTree(DEFINITION), authority.roleDefinition(AppRole.ADMIN));
        for (String invalid :
                new String[] {
                    DEFINITION.replace("ADMIN", "OWNER"),
                    DEFINITION.replace(CLIENT, "other"),
                    DEFINITION.replace("false", "true"),
                    DEFINITION.replace("true", "\"true\""),
                    DEFINITION.replace("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", "malformed")
                }) {
            stub(DEFINITION_PATH, invalid);
            assertUnavailable(() -> authority.roleDefinition(AppRole.ADMIN));
        }
        assertUnavailable(() -> authority.roleDefinition(AppRole.USER));
        assertUnavailable(() -> authority.roleDefinition(null));
        verify(readOnlyToken, times(6)).get();
    }

    @Test
    void rejectsOtherOriginAndMalformedApplicationClientUuid() {
        assertThrows(
                IllegalArgumentException.class,
                () ->
                        new StagingAdminTargetAuthority(
                                accounts,
                                URI.create("http://production-keycloak:8080"),
                                CLIENT,
                                readOnlyToken,
                                transport));
        assertThrows(
                IllegalArgumentException.class,
                () ->
                        new StagingAdminTargetAuthority(
                                accounts, ORIGIN, "../other", readOnlyToken, transport));
    }

    @Test
    void providerErrorsDoNotExposeTokensOrTargetData() {
        ready();
        when(transport.request(any(), eq("Bearer synthetic-token"), eq(null)))
                .thenThrow(new IllegalStateException("synthetic-user synthetic-token"));
        assertUnavailable(() -> authority.read(2));
        when(readOnlyToken.get()).thenReturn("bad token");
        assertUnavailable(() -> authority.read(2));
    }

    private void ready() {
        when(accounts.adminTarget(2, ISSUER)).thenReturn(Optional.of(TARGET));
        when(readOnlyToken.get()).thenReturn("synthetic-token");
        stub(USER_PATH, USER);
        stub(ROLE_PATH, "[]");
        stub(USER_PATH + "/sessions", "[]");
        stub(OFFLINE_PATH, "[]");
    }

    private void stub(String path, String response) {
        when(transport.request(ORIGIN.resolve(path), "Bearer synthetic-token", null))
                .thenReturn(JSON.readTree(response));
    }

    private static void assertUnavailable(org.junit.jupiter.api.function.Executable action) {
        var failure = assertThrows(IllegalStateException.class, action);
        assertEquals("Administrative target state unavailable", failure.getMessage());
        assertEquals(null, failure.getCause());
    }
}
