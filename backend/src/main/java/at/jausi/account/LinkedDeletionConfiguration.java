package at.jausi.account;

import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import tools.jackson.databind.json.JsonMapper;

@Configuration(proxyBeanMethods = false)
class LinkedDeletionConfiguration {
    @Bean
    Runtime linkedDeletionRuntime(
            Environment env,
            LinkedDeletionStore store,
            AccountRepository accounts,
            AccountService sessions,
            IdentitySessionStatus status,
            LiveRoleSource roles,
            JsonMapper json) {
        try {
            for (String required :
                    new String[] {
                        "jausi.identity.enabled",
                        "jausi.identity.deletion.enabled",
                        "jausi.identity.deletion.approved",
                        "jausi.identity.deletion.retention-approved",
                        "jausi.identity.strict-session-validation",
                        "jausi.identity.live-session-source-enabled",
                        "jausi.identity.live-role-source-enabled"
                    }) {
                if (!"true".equals(env.getProperty(required))) return Runtime.disabled();
            }
            String boundary = env.getProperty("jausi.deployment.protected-staging", "");
            if (!(boundary.equals("true") || boundary.equals("false"))) return Runtime.disabled();
            var deployment =
                    IdentityDeployment.approved(
                                    env.getProperty("jausi.deployment.environment", "UNKNOWN"),
                                    env.getProperty(
                                            "spring.security.oauth2.client.provider.keycloak.issuer-uri",
                                            ""),
                                    boundary.equals("true"),
                                    "true"
                                            .equals(
                                                    env.getProperty(
                                                            "jausi.identity.deletion.production-approved")))
                            .orElse(null);
            if (deployment == null
                    || !(roles instanceof KeycloakLiveRoleSource)
                    || !(status instanceof KeycloakIdentitySessionStatus
                            || status instanceof RevocationAwareIdentitySessionStatus r
                                    && r.hasAuthoritativeDelegate())) return Runtime.disabled();
            String secret = env.getProperty("jausi.identity.deletion.client-secret", "");
            String readerSecret = env.getProperty("jausi.identity.session-client-secret", "");
            String appSecret =
                    env.getProperty(
                            "spring.security.oauth2.client.registration.keycloak.client-secret",
                            "");
            if (!StagingAdminActionsConfiguration.validSecret(secret)
                    || !StagingAdminActionsConfiguration.validSecret(readerSecret)
                    || !StagingAdminActionsConfiguration.validSecret(appSecret)
                    || secret.equals(readerSecret)
                    || secret.equals(appSecret)
                    || readerSecret.equals(appSecret)) return Runtime.disabled();
            var transport =
                    new PrivateKeycloakTransport(
                            deployment.origin(), deployment.forwardedHost(), json);
            var reader =
                    new StagingAdminReadTokenSource(
                            env.getProperty("jausi.identity.session-client-id"),
                            readerSecret,
                            transport,
                            deployment);
            var target =
                    new StagingAdminTargetAuthority(
                            accounts,
                            deployment,
                            env.getProperty("jausi.identity.application-client-uuid"),
                            reader,
                            transport);
            var removal =
                    new PrivateIdentityDeletionClient(
                            deployment,
                            new StagingAdminTokenSource(
                                    StagingAdminTokenSource.Purpose.DELETION,
                                    secret,
                                    json,
                                    deployment),
                            candidate -> {
                                var observed = target.read(candidate.accountId());
                                return observed.targetId() == candidate.accountId()
                                        && candidate.subject().equals(observed.subject())
                                        && observed.roles().equals(Set.of(AppRole.USER));
                            },
                            PrivateIdentityDeletionClient.network(deployment));
            return new Runtime(new LinkedDeletionService(store, removal, target, sessions));
        } catch (RuntimeException unavailable) {
            return Runtime.disabled();
        }
    }

    record Runtime(LinkedDeletionService service) {
        boolean enabled() {
            return service != null;
        }

        static Runtime disabled() {
            return new Runtime(null);
        }
    }
}
