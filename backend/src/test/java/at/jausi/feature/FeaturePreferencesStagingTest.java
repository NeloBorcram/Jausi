package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

@ApiTest
@TestPropertySource(
        properties = {
            "jausi.features.kill-switch=false",
            "jausi.features.rules=developer-preview=ALL",
            "jausi.features.controls.enabled=true",
            "jausi.features.controls.environment=STAGING",
            "jausi.features.controls.protected-staging=true",
            "jausi.features.controls.developer-preview.visibility=VISIBLE_TOGGLEABLE",
            "jausi.features.controls.developer-preview.exposure-approved=true",
            "jausi.features.controls.developer-preview.security-approved=true",
            "jausi.features.controls.developer-preview.privacy-approved=true"
        })
class FeaturePreferencesStagingTest {
    private static final String PATH = "/api/account/feature-preferences";
    @LocalServerPort int port;

    @Test
    void ordinaryProtectedStagingAccountCanOptOutAndRestoreOnlyItsOwnExposure() {
        var first = TestAccount.register(port);
        var second = TestAccount.register(port);
        var initial = first.client().get(PATH);
        assertThat(initial.status()).isEqualTo(200);
        assertThat(initial.headers().firstValue("cache-control")).hasValue("no-store");
        assertThat(initial.json().path("tier").asString()).isEqualTo("FULL");
        assertThat(initial.json().path("features")).hasSize(1);
        assertThat(initial.json().path("features").get(0).path("key").asString())
                .isEqualTo("developer-preview");
        assertThat(initial.json().path("features").get(0).path("visibility").asString())
                .isEqualTo("VISIBLE_TOGGLEABLE");
        assertThat(initial.json().path("features").get(0).path("enabled").asBoolean()).isTrue();

        var saved =
                first.client()
                        .send(
                                "PATCH",
                                PATH,
                                Map.of("feature", "developer-preview", "enabled", false),
                                true);
        assertThat(saved.status()).isEqualTo(200);
        assertThat(saved.headers().firstValue("cache-control")).hasValue("no-store");
        assertThat(saved.json().path("features").get(0).path("enabled").asBoolean()).isFalse();
        assertThat(first.loginOnNewDevice(port).get(PATH).json()).isEqualTo(saved.json());
        assertThat(
                        first.client()
                                .get("/api/auth/features")
                                .json()
                                .path("developerPreview")
                                .asBoolean())
                .isFalse();
        assertThat(
                        second.client()
                                .get("/api/auth/features")
                                .json()
                                .path("developerPreview")
                                .asBoolean())
                .isTrue();
        assertThat(
                        first.client()
                                .send(
                                        "PATCH",
                                        PATH,
                                        Map.of("feature", "developer-preview", "enabled", true),
                                        true)
                                .status())
                .isEqualTo(200);
        assertThat(
                        first.client()
                                .get("/api/auth/features")
                                .json()
                                .path("developerPreview")
                                .asBoolean())
                .isTrue();
        assertThat(first.client().get("/api/auth/permissions").json().path("roles")).hasSize(1);
    }

    @Test
    void preferenceMutationRequiresCsrfAndCannotGrantAdministrativeAccess() {
        var client = TestAccount.register(port).client();
        assertThat(
                        client.send(
                                        "PATCH",
                                        PATH,
                                        Map.of("feature", "developer-preview", "enabled", false),
                                        false)
                                .status())
                .isEqualTo(403);
        assertThat(client.get(PATH).json().path("features").get(0).path("enabled").asBoolean())
                .isTrue();
        assertThat(client.get("/api/admin/users?q=member").status()).isEqualTo(403);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "{\"feature\":\"developer-preview\"}",
                "{\"feature\":\"developer-preview\",\"enabled\":\"true\"}",
                "{\"feature\":\"developer-preview\",\"enabled\":null}",
                "{\"feature\":\"inventory-detailed\",\"enabled\":true}",
                "{\"feature\":\"admin-console\",\"enabled\":true}",
                "{\"feature\":\"developer-preview\",\"enabled\":true,\"accountId\":999}",
                "{\"feature\":\"developer-preview\",\"enabled\":true,\"tier\":\"FULL\"}",
                "{\"feature\":\"developer-preview\",\"enabled\":true,\"visibility\":\"VISIBLE_TOGGLEABLE\"}"
            })
    void malformedOrPrivilegeBearingRequestsDoNotChangePreferences(String body) {
        var client = TestAccount.register(port).client();
        var before = client.get(PATH).json();
        assertThat(client.send("PATCH", PATH, body, true).status()).isEqualTo(400);
        assertThat(client.get(PATH).json()).isEqualTo(before);
    }
}
