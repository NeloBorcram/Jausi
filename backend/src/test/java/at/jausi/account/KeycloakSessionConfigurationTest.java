package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class KeycloakSessionConfigurationTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String UUID = "76bf5a55-a5bb-4a05-acab-229f3d9b40bd";
    private final KeycloakSessionConfiguration config = new KeycloakSessionConfiguration();

    private IdentitySessionStatus create(
            boolean identity, String issuer, String serviceClient, String serviceSecret) {
        return config.liveIdentitySessionStatus(
                identity,
                issuer,
                "jausi",
                "example-app-secret-not-real",
                serviceClient,
                serviceSecret,
                UUID,
                Clock.systemUTC(),
                JsonMapper.builder().build());
    }

    @Test
    void knownIsolatedEnvironmentAllowsDedicatedReadOnlyClient() {
        assertThat(create(true, ISSUER, "jausi-session-reader", "example-service-secret-not-real"))
                .isNotNull();
    }

    @Test
    void rejectsUnknownIssuerMissingIdentityAndSharedCredentials() {
        assertThatThrownBy(() ->
                        create(
                                true,
                                "https://other.invalid/realms/jausi",
                                "jausi-session-reader",
                                "example-service-secret-not-real"))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() ->
                        create(
                                false,
                                ISSUER,
                                "jausi-session-reader",
                                "example-service-secret-not-real"))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> create(true, ISSUER, "jausi", "example-service-secret-not-real"))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() ->
                        create(true, ISSUER, "jausi-session-reader", "example-app-secret-not-real"))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> create(true, ISSUER, "jausi-session-reader", ""))
                .isInstanceOf(RuntimeException.class);
    }
}
