package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;

class StagingAdminActionsConfigurationTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String SUPPORT_SECRET = "synthetic-support-gateway-secret";
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final AdminActionLedgerRepository ledger = mock(AdminActionLedgerRepository.class);
    private final KeycloakSessionClient client = mock(KeycloakSessionClient.class);
    private final IdentitySessionStatus status =
            new KeycloakIdentitySessionStatus(ISSUER, "jausi", client);
    private final LiveRoleSource live = new KeycloakLiveRoleSource(status, ISSUER, "jausi", client);

    @Test
    void defaultConfigurationIsDisabledWithoutReadingOrMutatingExternalState() {
        assertThat(runtime(new MockEnvironment()).enabled()).isFalse();
        verifyNoInteractions(current, roles, accounts, ledger, client);
    }

    @Test
    void completeConfigurationComposesStatusOnlyCommandWithoutAnyNetworkOrDatabaseActivity() {
        var result = runtime(approved());
        assertThat(result.enabled()).isTrue();
        assertThat(result.command()).isNotNull();
        assertThat(result.toString())
                .doesNotContain("synthetic-read", SUPPORT_SECRET, "synthetic-app");
        verifyNoInteractions(current, roles, accounts, ledger, client);
    }

    @Test
    void everyActivationBoundaryAndApprovalMustBeExplicit() {
        for (String gate :
                new String[] {
                    "jausi.admin.actions.enabled",
                    "jausi.admin.actions.support-gateway-enabled",
                    "jausi.admin.actions.approved",
                    "jausi.admin.actions.retention-approved",
                    "jausi.admin.actions.protected-staging",
                    "jausi.admin.console.enabled",
                    "jausi.admin.users.enabled",
                    "jausi.admin.audit.enabled",
                    "jausi.identity.enabled",
                    "jausi.identity.live-session-source-enabled",
                    "jausi.identity.live-role-source-enabled",
                    "jausi.identity.strict-session-validation"
                }) {
            assertThat(runtime(approved().withProperty(gate, "false")).enabled())
                    .as(gate)
                    .isFalse();
            assertThat(runtime(approved().withProperty(gate, "TRUE")).enabled()).as(gate).isFalse();
        }
        assertThat(
                        runtime(
                                        approved()
                                                .withProperty(
                                                        "jausi.admin.actions.environment",
                                                        "PRODUCTION"))
                                .enabled())
                .isFalse();
        assertThat(
                        runtime(
                                        approved()
                                                .withProperty(
                                                        "spring.security.oauth2.client.provider.keycloak.issuer-uri",
                                                        "https://auth.jausi.at/realms/jausi"))
                                .enabled())
                .isFalse();
        verifyNoInteractions(current, roles, accounts, ledger, client);
    }

    @Test
    void invalidOrSharedCredentialsAndWrongReaderNeverAdvertiseAnAction() {
        for (var configuration :
                new MockEnvironment[] {
                    approved().withProperty("jausi.admin.actions.support-client-secret", ""),
                    approved()
                            .withProperty(
                                    "jausi.admin.actions.support-client-secret", "synthetic-read"),
                    approved()
                            .withProperty(
                                    "jausi.admin.actions.support-client-secret", "synthetic-app"),
                    approved()
                            .withProperty(
                                    "jausi.identity.session-client-id", "jausi-admin-support"),
                    approved().withProperty("jausi.identity.application-client-uuid", "not-a-uuid")
                }) assertThat(runtime(configuration).enabled()).isFalse();
        verifyNoInteractions(current, roles, accounts, ledger, client);
    }

    @Test
    void discoveryUsesTheSameRuntimeGateAndCurrentEffectiveRoles() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER), Set.of(AppRole.USER));
        when(roles.sensitiveRoles())
                .thenReturn(Set.of(AppRole.USER, AppRole.OWNER), Set.of(AppRole.USER));
        var controller =
                new RolePermissionsController(roles, true, true, true, runtime(approved()));
        assertThat(controller.permissions().adminActions()).isTrue();
        assertThat(controller.permissions().adminActions()).isFalse();
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(roles.sensitiveRoles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        assertThat(
                        new RolePermissionsController(
                                        roles, true, true, true, runtime(new MockEnvironment()))
                                .permissions()
                                .adminActions())
                .isFalse();
    }

    @Test
    void roleCredentialAndAllIndependentApprovalsAreRequiredWithoutNetwork() {
        var env =
                approved()
                        .withProperty("jausi.admin.roles.enabled", "true")
                        .withProperty("jausi.admin.roles.approved", "true")
                        .withProperty("jausi.admin.roles.retention-approved", "true")
                        .withProperty("jausi.admin.roles.client-secret", "synthetic-role-writer");
        assertThat(runtime(env).rolesEnabled()).isTrue();
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(roles.sensitiveRoles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        assertThat(
                        new RolePermissionsController(roles, true, true, true, runtime(env))
                                .permissions()
                                .adminRoles())
                .isTrue();
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        when(roles.sensitiveRoles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        assertThat(
                        new RolePermissionsController(roles, true, true, true, runtime(env))
                                .permissions()
                                .adminRoles())
                .isFalse();
        for (String gate :
                new String[] {
                    "jausi.admin.roles.enabled",
                    "jausi.admin.roles.approved",
                    "jausi.admin.roles.retention-approved"
                }) {
            env.withProperty(gate, "false");
            assertThat(runtime(env).rolesEnabled()).isFalse();
            assertThat(runtime(env).enabled()).isTrue();
            env.withProperty(gate, "true");
        }
        for (String secret : new String[] {"synthetic-app", "synthetic-read", SUPPORT_SECRET, ""})
            assertThat(
                            runtime(env.withProperty("jausi.admin.roles.client-secret", secret))
                                    .rolesEnabled())
                    .isFalse();
        verifyNoInteractions(current, accounts, ledger, client);
    }

    private StagingAdminActionsConfiguration.Runtime runtime(MockEnvironment environment) {
        return new StagingAdminActionsConfiguration()
                .stagingAdminActionsRuntime(
                        current,
                        roles,
                        accounts,
                        ledger,
                        status,
                        live,
                        environment,
                        JsonMapper.builder().build());
    }

    private static MockEnvironment approved() {
        return new MockEnvironment()
                .withProperty("jausi.admin.actions.enabled", "true")
                .withProperty("jausi.admin.actions.support-gateway-enabled", "true")
                .withProperty("jausi.admin.actions.approved", "true")
                .withProperty("jausi.admin.actions.retention-approved", "true")
                .withProperty("jausi.admin.actions.environment", "STAGING")
                .withProperty("jausi.admin.actions.protected-staging", "true")
                .withProperty("jausi.admin.console.enabled", "true")
                .withProperty("jausi.admin.users.enabled", "true")
                .withProperty("jausi.admin.audit.enabled", "true")
                .withProperty("jausi.identity.enabled", "true")
                .withProperty("jausi.identity.strict-session-validation", "true")
                .withProperty("jausi.identity.live-session-source-enabled", "true")
                .withProperty("jausi.identity.live-role-source-enabled", "true")
                .withProperty("spring.security.oauth2.client.provider.keycloak.issuer-uri", ISSUER)
                .withProperty(
                        "spring.security.oauth2.client.registration.keycloak.client-id", "jausi")
                .withProperty(
                        "spring.security.oauth2.client.registration.keycloak.client-secret",
                        "synthetic-app")
                .withProperty(
                        "jausi.identity.application-client-uuid",
                        "11111111-2222-3333-4444-555555555555")
                .withProperty("jausi.identity.session-client-id", "jausi-session-reader")
                .withProperty("jausi.identity.session-client-secret", "synthetic-read")
                .withProperty("jausi.admin.actions.support-client-secret", SUPPORT_SECRET);
    }
}
