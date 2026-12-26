package at.jausi.account;

import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** No activation by default. Configuration is trusted server input, never browser metadata. */
@Configuration(proxyBeanMethods = false)
class StagingAdminActionsConfiguration {
    private static final List<String> REQUIRED =
            List.of(
                    "jausi.admin.actions.enabled",
                    "jausi.admin.actions.approved",
                    "jausi.admin.actions.retention-approved",
                    "jausi.admin.actions.support-gateway-enabled",
                    "jausi.admin.console.enabled",
                    "jausi.admin.users.enabled",
                    "jausi.admin.audit.enabled",
                    "jausi.identity.enabled",
                    "jausi.identity.live-session-source-enabled",
                    "jausi.identity.live-role-source-enabled");

    @Bean
    Runtime stagingAdminActionsRuntime(
            CurrentAccount current,
            CurrentRoles roles,
            AccountRepository accounts,
            AdminActionLedgerRepository ledger,
            IdentitySessionStatus status,
            LiveRoleSource liveRoles,
            Environment environment,
            JsonMapper json) {
        try {
            if ("PRODUCTION".equals(environment.getProperty("jausi.admin.actions.environment"))
                    && !"false"
                            .equals(
                                    environment.getProperty(
                                            "jausi.admin.actions.protected-staging")))
                return Runtime.disabled();
            var deployment =
                    IdentityDeployment.approved(
                                    environment.getProperty(
                                            "jausi.admin.actions.environment", "UNKNOWN"),
                                    environment.getProperty(
                                            "spring.security.oauth2.client.provider.keycloak.issuer-uri",
                                            ""),
                                    "true"
                                            .equals(
                                                    environment.getProperty(
                                                            "jausi.admin.actions.protected-staging")),
                                    "true"
                                            .equals(
                                                    environment.getProperty(
                                                            "jausi.admin.actions.production-approved")))
                            .orElse(null);
            if (deployment == null
                    || REQUIRED.stream()
                            .anyMatch(key -> !"true".equals(environment.getProperty(key)))
                    || !"true"
                            .equals(
                                    environment.getProperty(
                                            "jausi.identity.strict-session-validation",
                                            environment.getProperty(
                                                    "JAUSI_IDENTITY_STRICT_SESSION_VALIDATION",
                                                    "false")))
                    || !"jausi"
                            .equals(
                                    environment.getProperty(
                                            "spring.security.oauth2.client.registration.keycloak.client-id"))
                    || !(liveRoles instanceof KeycloakLiveRoleSource)
                    || !(status instanceof KeycloakIdentitySessionStatus
                            || status instanceof RevocationAwareIdentitySessionStatus revocation
                                    && revocation.hasAuthoritativeDelegate()))
                return Runtime.disabled();

            String uuid = environment.getProperty("jausi.identity.application-client-uuid", "");
            String reader = environment.getProperty("jausi.identity.session-client-id", "");
            String readSecret = environment.getProperty("jausi.identity.session-client-secret", "");
            String supportSecret =
                    environment.getProperty("jausi.admin.actions.support-client-secret", "");
            String appSecret =
                    environment.getProperty(
                            "spring.security.oauth2.client.registration.keycloak.client-secret",
                            "");
            if (!uuid.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
                    || !validSecret(appSecret)
                    || !validSecret(readSecret)
                    || !validSecret(supportSecret)
                    || !supportSecret.matches("[A-Za-z0-9_-]{20,128}")
                    || readSecret.equals(appSecret)
                    || supportSecret.equals(appSecret)
                    || supportSecret.equals(readSecret)) return Runtime.disabled();

            var strictJson =
                    json.rebuild()
                            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
                            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                            .build();
            var transport =
                    new PrivateKeycloakTransport(
                            deployment.origin(), deployment.forwardedHost(), strictJson);
            var readTokens =
                    new StagingAdminReadTokenSource(reader, readSecret, transport, deployment);
            var target =
                    new StagingAdminTargetAuthority(
                            accounts, deployment, uuid, readTokens, transport);
            var support =
                    new KeycloakSupportClient(
                            deployment,
                            () -> supportSecret,
                            new StagingAdminWriteTransport(
                                    deployment,
                                    StagingAdminTokenSource.Purpose.SUPPORT,
                                    uuid,
                                    true),
                            true);
            StagingAdminCommand roleCommand = null;
            String roleSecret = environment.getProperty("jausi.admin.roles.client-secret", "");
            if (List.of(
                                    "jausi.admin.roles.enabled",
                                    "jausi.admin.roles.approved",
                                    "jausi.admin.roles.retention-approved")
                            .stream()
                            .allMatch(key -> "true".equals(environment.getProperty(key)))
                    && validSecret(roleSecret)
                    && !roleSecret.equals(appSecret)
                    && !roleSecret.equals(readSecret)
                    && !roleSecret.equals(supportSecret)) {
                var writes =
                        new KeycloakRoleWriteClient(
                                deployment,
                                uuid,
                                new StagingAdminTokenSource(
                                        StagingAdminTokenSource.Purpose.ROLES,
                                        roleSecret,
                                        strictJson,
                                        deployment),
                                new StagingAdminWriteTransport(
                                        deployment, StagingAdminTokenSource.Purpose.ROLES, uuid));
                roleCommand =
                        new StagingAdminCommand(current, roles, ledger, target, support, writes);
            }
            return new Runtime(
                    new StagingAdminCommand(current, roles, ledger, target, support), roleCommand);
        } catch (RuntimeException invalid) {
            return Runtime.disabled();
        }
    }

    static boolean validSecret(String value) {
        return value != null
                && !value.isBlank()
                && value.length() <= 4096
                && value.chars().noneMatch(Character::isISOControl);
    }

    record Runtime(StagingAdminCommand command, StagingAdminCommand roleCommand) {
        Runtime(StagingAdminCommand command) {
            this(command, null);
        }

        boolean rolesEnabled() {
            return roleCommand != null;
        }

        boolean enabled() {
            return command != null;
        }

        static Runtime disabled() {
            return new Runtime(null);
        }

        @Override
        public String toString() {
            return "StagingAdminActionsRuntime[redacted]";
        }
    }
}
