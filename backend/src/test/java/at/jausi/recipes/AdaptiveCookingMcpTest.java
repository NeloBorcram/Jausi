package at.jausi.recipes;

import static at.jausi.recipes.AdaptiveCookingRecipeApiTest.assertAdaptive;
import static at.jausi.recipes.AdaptiveCookingRecipeApiTest.confirmation;
import static at.jausi.recipes.AdaptiveCookingRecipeApiTest.portable;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

/** Test the existing MCP channel rather than inventing a second import path. */
@ApiTest
@TestPropertySource(
        properties = {
            "jausi.recipe-import.enabled=true",
            "jausi.recipe-integration.external-enabled=true",
            "jausi.recipe-integration.allow-all-users=true"
        })
class AdaptiveCookingMcpTest {
    @LocalServerPort int port;

    private JsonNode call(ApiClient external, String name, Object args) {
        var response =
                external.post(
                        "/api/v1/external/mcp",
                        Map.of(
                                "jsonrpc",
                                "2.0",
                                "id",
                                1,
                                "method",
                                "tools/call",
                                "params",
                                Map.of("name", name, "arguments", args)));
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        return response.json().path("result");
    }

    private ApiClient token(ApiClient browser) {
        var grant =
                browser.post(
                        "/api/v1/integration-tokens",
                        Map.of("scopes", List.of("recipes:read", "recipes:write")));
        assertThat(grant.status()).as(grant.toString()).isEqualTo(201);
        return new ApiClient(port)
                .header("Authorization", "Bearer " + grant.json().path("token").asString());
    }

    @Test
    void toolsDiscoverAdaptiveFormatAndValidateCreateReadAndRetryExactVariant() {
        var browser = TestAccount.register(port).client();
        var external = token(browser);
        var tools =
                external.post(
                        "/api/v1/external/mcp",
                        Map.of("jsonrpc", "2.0", "id", 1, "method", "tools/list"));
        assertThat(tools.status()).isEqualTo(200);
        assertThat(tools.json().toString()).contains("1.0", "1.1", "stepDetails", "variants");

        var validated = call(external, "validate_recipe", Map.of("recipe", portable()));
        assertThat(validated.path("isError").asBoolean()).isFalse();
        var preview = validated.path("structuredContent").path("data");
        assertThat(preview.path("ready").asBoolean()).isTrue();
        assertThat(preview.path("variantMappings")).hasSize(2);
        assertThat(browser.get("/api/recipes").json()).isEmpty();
        var request = confirmation(preview.path("recipe"));
        var result = call(external, "create_personal_recipe", request);
        assertThat(result.path("isError").asBoolean()).isFalse();
        var data = result.path("structuredContent").path("data");
        assertAdaptive(data);
        long recipeId = data.path("id").asLong();
        assertThat(recipeId).isPositive();
        assertThat(
                        call(external, "create_personal_recipe", request)
                                .path("structuredContent")
                                .path("data"))
                .isEqualTo(data);
        assertThat(browser.get("/api/recipes").json()).hasSize(1);
        assertAdaptive(browser.get("/api/recipes/" + recipeId).json());
        var portableRead = call(external, "get_recipe", Map.of("id", recipeId));
        assertThat(portableRead.path("isError").asBoolean()).isFalse();
        assertThat(
                        portableRead
                                .path("structuredContent")
                                .path("data")
                                .path("schemaVersion")
                                .asString())
                .isEqualTo("1.1");
        assertThat(portableRead.path("structuredContent").path("data").path("variants")).hasSize(2);
        var stranger = token(TestAccount.register(port).client());
        assertThat(call(stranger, "get_recipe", Map.of("id", recipeId)).path("isError").asBoolean())
                .isTrue();
    }
}
