package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

@ApiTest
class FeaturePreferencesBoundaryTest {
    private static final String PATH = "/api/account/feature-preferences";
    @LocalServerPort int port;

    @Test
    void endpointsRequireAnAuthenticatedSession() {
        var client = new ApiClient(port);
        assertThat(client.get(PATH).status()).isEqualTo(401);
        assertThat(
                        client.send(
                                        "PATCH",
                                        PATH,
                                        Map.of("feature", "developer-preview", "enabled", true),
                                        true)
                                .status())
                .isEqualTo(401);
    }

    @Test
    void defaultConfigurationExposesNoControlsAndCannotBeOverriddenByHeaders() {
        var client = TestAccount.register(port).client();
        client.header("X-Jausi-Environment", "STAGING").header("X-Jausi-Tier", "FULL");
        var read = client.get(PATH);
        assertThat(read.status()).isEqualTo(200);
        assertThat(read.headers().firstValue("cache-control")).hasValue("no-store");
        assertThat(read.json().path("tier").isNull()).isTrue();
        assertThat(read.json().path("features").isArray()).isTrue();
        assertThat(read.json().path("features")).isEmpty();
        assertThat(
                        client.send(
                                        "PATCH",
                                        PATH,
                                        Map.of("feature", "developer-preview", "enabled", true),
                                        true)
                                .status())
                .isEqualTo(403);
        assertThat(client.get("/api/auth/features").json().path("developerPreview").asBoolean())
                .isFalse();
    }
}
