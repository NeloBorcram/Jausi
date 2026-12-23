package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;

class KeycloakLiveRoleConfigurationTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private final KeycloakLiveRoleConfiguration config = new KeycloakLiveRoleConfiguration();
    private final KeycloakSessionClient client = mock(KeycloakSessionClient.class);
    private final IdentitySessionStatus status =
            new KeycloakIdentitySessionStatus(ISSUER, "jausi", client);

    @Test
    void requiresStrictSessionValidationAndRealStatus() {
        assertThat(config.liveRoleSource(true, ISSUER, "jausi", status, client)).isNotNull();
        assertThatThrownBy(() -> config.liveRoleSource(false, ISSUER, "jausi", status, client))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() ->
                        config.liveRoleSource(
                                true,
                                ISSUER,
                                "jausi",
                                new FailClosedIdentitySessionStatus(),
                                client))
                .isInstanceOf(RuntimeException.class);
    }
}
