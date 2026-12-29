package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

@ApiTest
@TestPropertySource(
        properties = {
            "jausi.recipe-import.enabled=true",
            "jausi.recipe-integration.external-enabled=true",
            "jausi.recipe-integration.allow-all-users=true"
        })
class ExternalRecipeAccessTest {
    @LocalServerPort int port;

    @Test
    void bearerCannotUseBrowserRoutesAndCookiesCannotUseExternalRoutes() {
        ApiClient browser = TestAccount.register(port).client();
        var grant =
                browser.post(
                        "/api/v1/integration-tokens",
                        Map.of("scopes", List.of("ingredients:read")));
        assertThat(grant.status()).isEqualTo(201);
        String token = grant.json().path("token").asString();
        assertThat(token).startsWith("jr_");
        ApiClient external = new ApiClient(port).header("Authorization", "Bearer " + token);
        assertThat(external.get("/api/v1/external/ingredients?search=Reis").status())
                .isEqualTo(200);
        assertThat(external.get("/api/v1/external/recipes").status()).isEqualTo(403);
        assertThat(external.get("/api/recipes").status()).isEqualTo(401);
        assertThat(browser.get("/api/v1/external/ingredients").status()).isEqualTo(401);
        assertThat(browser.get("/api/v1/integration-tokens").json().toString())
                .doesNotContain(token);
        assertThat(
                        browser.delete(
                                        "/api/v1/integration-tokens/"
                                                + grant.json().path("id").asString())
                                .status())
                .isEqualTo(204);
        assertThat(external.get("/api/v1/external/ingredients").status()).isEqualTo(401);
    }

    @Test
    void mcpAndGrantStopWorkingWhenIssuingSessionEnds() {
        var account = TestAccount.register(port);
        var browser = account.client();
        var grant =
                browser.post(
                        "/api/v1/integration-tokens", Map.of("scopes", List.of("recipes:write")));
        assertThat(grant.status()).isEqualTo(201);
        var external =
                new ApiClient(port)
                        .header("Authorization", "Bearer " + grant.json().path("token").asString());
        var tools =
                external.post(
                        "/api/v1/external/mcp",
                        Map.of("jsonrpc", "2.0", "id", 1, "method", "tools/list"));
        assertThat(tools.status()).isEqualTo(200);
        assertThat(tools.json().toString())
                .contains("create_personal_recipe")
                .doesNotContain("propose_catalog_recipe");
        assertThat(browser.delete("/api/session").status()).isEqualTo(204);
        assertThat(
                        external.post(
                                        "/api/v1/external/mcp",
                                        Map.of("jsonrpc", "2.0", "id", 2, "method", "tools/list"))
                                .status())
                .isEqualTo(401);
    }

    @Test
    void ordinaryAccountCannotMintPublishingOrCatalogScopeAndCsrfIsRequired() {
        ApiClient browser = TestAccount.register(port).client();
        assertThat(
                        browser.post(
                                        "/api/v1/integration-tokens",
                                        Map.of("scopes", List.of("catalog:publish")))
                                .status())
                .isEqualTo(400);
        assertThat(
                        browser.post(
                                        "/api/v1/integration-tokens",
                                        Map.of("scopes", List.of("catalog:drafts:write")))
                                .status())
                .isEqualTo(403);
        assertThat(
                        browser.send(
                                        "POST",
                                        "/api/v1/integration-tokens",
                                        Map.of("scopes", List.of("recipes:read")),
                                        false)
                                .status())
                .isEqualTo(403);
    }
}
