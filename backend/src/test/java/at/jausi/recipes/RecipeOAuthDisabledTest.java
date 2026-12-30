package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

@ApiTest
@TestPropertySource(
        properties = {
            "jausi.recipe-import.enabled=true",
            "jausi.recipe-integration.external-enabled=true",
            "jausi.recipe-integration.allow-all-users=true",
            "jausi.recipe-integration.oauth-enabled=false"
        })
class RecipeOAuthDisabledTest {
    @LocalServerPort int port;

    @Test
    void oauthRemainsDisabledWhileLegacyManualTokensContinueToWork() {
        var browser = TestAccount.register(port).client();
        var external = new ApiClient(port);
        assertThat(external.get("/.well-known/oauth-authorization-server").status()).isEqualTo(404);
        assertThat(
                        external.get("/.well-known/oauth-protected-resource/api/v1/external/mcp")
                                .status())
                .isEqualTo(404);
        assertThat(browser.get("/api/v1/recipe-oauth/consent").status()).isEqualTo(404);
        var challenge = external.get("/api/v1/external/mcp");
        assertThat(challenge.status()).isEqualTo(401);
        assertThat(challenge.headers().firstValue("WWW-Authenticate").orElse(""))
                .doesNotContain("resource_metadata");
        var manual =
                browser.post(
                        "/api/v1/integration-tokens",
                        Map.of("scopes", List.of("ingredients:read")));
        assertThat(manual.status()).isEqualTo(201);
        var legacy =
                external.header(
                        "Authorization", "Bearer " + manual.json().path("token").asString());
        assertThat(legacy.get("/api/v1/external/ingredients?search=Reis").status()).isEqualTo(200);
    }
}
