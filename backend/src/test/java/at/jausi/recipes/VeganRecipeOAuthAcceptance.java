package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.TestAccount;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;
import java.util.UUID;

/**
 * Independent acceptance fixture for the external OAuth recipe workflow. Uses only synthetic recipe
 * data and isolated disposable test accounts.
 */
final class VeganRecipeOAuthAcceptance {
    private static final String MCP = "/api/v1/external/mcp";
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private VeganRecipeOAuthAcceptance() {}

    static void run(int port, ApiClient browser, ApiClient external) {
        // Learn available tools after authorization: no publication or account administration.
        var initialized =
                external.post(
                        MCP,
                        Map.of(
                                "jsonrpc",
                                "2.0",
                                "id",
                                1,
                                "method",
                                "initialize",
                                "params",
                                Map.of(
                                        "protocolVersion", "2025-11-25",
                                        "capabilities", Map.of(),
                                        "clientInfo",
                                                Map.of(
                                                        "name", "jausi-oauth-test",
                                                        "version", "1.0"))));
        assertThat(initialized.status()).isEqualTo(200);
        assertThat(initialized.json().path("result").path("protocolVersion").asString())
                .isEqualTo("2025-11-25");
        assertThat(
                        external.post(
                                        MCP,
                                        Map.of(
                                                "jsonrpc",
                                                "2.0",
                                                "method",
                                                "notifications/initialized"))
                                .status())
                .isEqualTo(202);
        var tools = external.post(MCP, Map.of("jsonrpc", "2.0", "id", 2, "method", "tools/list"));
        assertThat(tools.status()).isEqualTo(200);
        assertThat(tools.json().toString())
                .contains("search_ingredients", "validate_recipe", "create_personal_recipe")
                .doesNotContain("propose_catalog_recipe", "publish", "admin");
        var expectedScopes =
                Map.of(
                        "search_ingredients", "ingredients:read",
                        "search_recipes", "recipes:read",
                        "get_recipe", "recipes:read",
                        "validate_recipe", "recipes:write",
                        "create_personal_recipe", "recipes:write");
        var listedTools = tools.json().path("result").path("tools");
        assertThat(listedTools).hasSize(expectedScopes.size());
        for (JsonNode tool : listedTools) {
            var name = tool.path("name").asString();
            assertThat(expectedScopes).containsKey(name);
            var security = tool.path("_meta").path("securitySchemes");
            assertThat(security).hasSize(1);
            assertThat(security.get(0).path("type").asString()).isEqualTo("oauth2");
            assertThat(security.get(0).path("scopes")).hasSize(1);
            assertThat(security.get(0).path("scopes").get(0).asString())
                    .isEqualTo(expectedScopes.get(name));
        }
        assertThat(listedTools.toString()).doesNotContain("catalog:drafts:write");

        // Explicit validation resolves names against exact seeded catalog entries.
        JsonNode recipe = JSON.readTree(VEGAN_RECIPE);
        var ingredient =
                successfulTool(
                        external, 3, "search_ingredients", Map.of("search", "Hafer-Kochcreme"));
        assertThat(ingredient.toString()).contains("Hafer-Kochcreme");
        var soy =
                successfulTool(
                        external, 4, "search_ingredients", Map.of("search", "Sojageschnetzeltes"));
        assertThat(soy.get(0).path("id").asLong()).isEqualTo(266);
        assertThat(soy.get(0).path("name").asString()).isEqualTo("Sojageschnetzeltes");

        // A separate synthetic unknown ingredient still prevents the model from saving.
        // Never treat catalog suggestions as automatic substitutions.
        JsonNode missing =
                JSON.readTree(
                        VEGAN_RECIPE.replace(
                                "Sojageschnetzeltes", "Synthetische NichtkatalogzutatXYZ"));
        var unresolved = successfulTool(external, 9, "validate_recipe", Map.of("recipe", missing));
        assertThat(unresolved.path("ready").asBoolean()).isFalse();
        assertThat(unresolved.path("mappings").get(0).path("status").asString())
                .isEqualTo("UNRESOLVED");
        assertThat(
                        unresolved
                                .path("recipe")
                                .path("ingredients")
                                .get(0)
                                .path("ingredientId")
                                .isNull())
                .isTrue();
        var rejected =
                call(
                        external,
                        10,
                        "create_personal_recipe",
                        Map.of(
                                "requestId",
                                UUID.randomUUID().toString(),
                                "recipe",
                                unresolved.path("recipe")));
        assertThat(rejected.status()).isEqualTo(200);
        assertThat(rejected.json().path("result").path("isError").asBoolean()).isTrue();
        assertThat(browser.get("/api/recipes").json()).isEmpty();

        var preview = successfulTool(external, 11, "validate_recipe", Map.of("recipe", recipe));
        assertThat(preview.path("ready").asBoolean()).isTrue();
        assertThat(preview.path("recipe").path("ingredients")).hasSize(14);
        assertThat(preview.path("recipe").path("ingredients").get(0).path("ingredientId").asLong())
                .isEqualTo(266);
        assertThat(browser.get("/api/recipes").json()).isEmpty();
        try {
            // Same confirmed request UUID is safe to retry; scope is limited to this account.
            var args =
                    Map.of(
                            "requestId", UUID.randomUUID().toString(),
                            "recipe", preview.path("recipe"));
            var recipeSaved = successfulTool(external, 5, "create_personal_recipe", args);
            long recipeId = recipeSaved.path("id").asLong();
            assertThat(recipeId).isPositive();
            assertThat(recipeSaved.path("cookUrl").asString())
                    .isEqualTo("https://oauth.example.invalid/recipes/" + recipeId + "?cook=1");
            assertThat(successfulTool(external, 6, "create_personal_recipe", args))
                    .isEqualTo(recipeSaved);
            assertThat(browser.get("/api/recipes").json()).hasSize(1);
            assertThat(
                            successfulTool(external, 7, "get_recipe", Map.of("id", recipeId))
                                    .path("steps"))
                    .isEqualTo(recipe.path("steps"));
            var ownerExport = browser.get("/api/v1/recipe-imports/" + recipeId + "/export");
            assertThat(ownerExport.status()).isEqualTo(200);
            assertThat(ownerExport.json().path("steps")).isEqualTo(recipe.path("steps"));
            assertThat(ownerExport.json().path("ingredients")).hasSize(14);
            assertThat(ownerExport.json().path("servings").asInt()).isEqualTo(3);

            var stranger = TestAccount.register(port).client();
            assertThat(stranger.get("/api/recipes").json()).isEmpty();
            assertThat(stranger.get("/api/v1/recipe-imports/" + recipeId + "/export").status())
                    .isEqualTo(404);
            assertThat(external.get("/api/recipes").status()).isEqualTo(401);
            assertThat(browser.get("/api/v1/external/recipes").status()).isEqualTo(401);
            var forbidden = call(external, 8, "propose_catalog_recipe", Map.of("de", recipe));
            assertThat(forbidden.status()).isEqualTo(200);
            assertThat(forbidden.json().path("result").path("isError").asBoolean()).isTrue();
            // The archive sorts ingredients alphabetically, independently of ordered steps.
            int soyStrips = 0;
            for (JsonNode line : ownerExport.json().path("ingredients")) {
                String name = line.path("name").asString();
                assertThat(name).doesNotContainIgnoringCase("tofu");
                if ("Sojageschnetzeltes".equals(name)) {
                    soyStrips++;
                    assertThat(line.path("quantity").asString()).isEqualTo("160 g");
                    assertThat(line.path("ingredientId").asLong()).isEqualTo(266);
                }
            }
            assertThat(soyStrips).isEqualTo(1);
        } finally {
            for (JsonNode saved : browser.get("/api/recipes").json()) {
                assertThat(browser.delete("/api/recipes/" + saved.path("id").asLong()).status())
                        .isEqualTo(204);
            }
        }
    }

    private static JsonNode successfulTool(
            ApiClient external, int id, String name, Map<String, ?> arguments) {
        var response = call(external, id, name, arguments);
        assertThat(response.status()).isEqualTo(200);
        assertThat(response.json().path("result").path("isError").asBoolean()).isFalse();
        return response.json().path("result").path("structuredContent").path("data");
    }

    private static ApiResponse call(
            ApiClient external, int id, String name, Map<String, ?> arguments) {
        return external.post(
                MCP,
                Map.of(
                        "jsonrpc",
                        "2.0",
                        "id",
                        id,
                        "method",
                        "tools/call",
                        "params",
                        Map.of("name", name, "arguments", arguments)));
    }

    private static final String VEGAN_RECIPE =
            """
            {
              "schemaVersion": "1.0",
              "name": "Veganes Pilzgeschnetzeltes mit Reis",
              "language": "de",
              "servings": 3,
              "preparationMinutes": 35,
              "diet": ["vegan"],
              "ingredients": [
                {"name":"Sojageschnetzeltes","quantity":"160 g"},
                {"name":"Champignon","quantity":"400 g"},
                {"name":"Hafer-Kochcreme","quantity":"250 ml"},
                {"name":"Gemüsebrühe","quantity":"200 ml"},
                {"name":"Zwiebel","quantity":"1 Stück"},
                {"name":"Knoblauch","quantity":"2 Zehen"},
                {"name":"Öl","quantity":"2 EL"},
                {"name":"Mehl","quantity":"1 EL"},
                {"name":"Sojasauce","quantity":"1 TL"},
                {"name":"Salz","quantity":"nach Geschmack"},
                {"name":"Pfeffer","quantity":"nach Geschmack"},
                {"name":"Muskatnuss","quantity":"1 Prise"},
                {"name":"Petersilie","quantity":"1 EL"},
                {"name":"Reis","quantity":"180 g"}
              ],
              "steps": [
                "Reis nach Packungsangabe garen.",
                "Sojageschnetzeltes in Rapsöl kräftig anbraten und beiseitestellen.",
                "Champignons in Scheiben schneiden, Zwiebel und Knoblauch fein schneiden.",
                "Pilze in Rapsöl kräftig anbraten. Zwiebel und Knoblauch hinzugeben und kurz anschwitzen.",
                "Mehl unterrühren, mit Gemüsebrühe ablöschen und Hafer-Kochcreme einrühren. Einige Minuten köcheln lassen.",
                "Mit Sojasauce, Salz und Pfeffer würzen. Sojageschnetzeltes erwärmen und mit Reis servieren."
              ]
            }
            """;
}
