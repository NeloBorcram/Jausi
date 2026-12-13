package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.create;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * T14: length limits of api/openapi.yaml 0.4.0 on POST and PUT /api/recipes: name 100, quantity 50,
 * instructions 10,000 characters, at most 50 ingredients. Exactly at the limit is accepted, one
 * more is a 400 VALIDATION (TOO_LONG, or TOO_MANY for the ingredients) and nothing is saved. A too
 * long quantity is reported on field "ingredients" (the contract has no per-item field path).
 */
@ApiTest
class RecipeLimitsTest {
    private static final int NAME_MAX = 100;
    private static final int QUANTITY_MAX = 50;
    private static final int INSTRUCTIONS_MAX = 10_000;
    private static final int INGREDIENTS_MAX = 50;

    @LocalServerPort int port;

    private static String chars(int count) {
        return "a".repeat(count);
    }

    private static String unique(int length) {
        String prefix = UUID.randomUUID().toString().substring(0, 8);
        return prefix + chars(length - prefix.length());
    }

    /** The first {@code count} distinct catalog ingredients, looked up through the API. */
    private static List<Map<String, Object>> lines(ApiClient client, int count) {
        ApiResponse response = client.get("/api/ingredients");
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        List<Map<String, Object>> lines = new ArrayList<>();
        for (JsonNode ingredient : response.json()) {
            if (lines.size() < count) {
                lines.add(line(ingredient.path("id").asLong(), null));
            }
        }
        assertThat(lines).hasSize(count);
        return lines;
    }

    private static List<Map<String, Object>> oneLine(ApiClient client) {
        return List.of(line(ingredientId(client, "Reis"), null));
    }

    private static long existingRecipe(ApiClient client) {
        return create(client, body(unique(20), oneLine(client), "Kochen."));
    }

    // POST

    @Test
    void createAcceptsNameQuantityAndInstructionsExactlyAtTheLimit() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(
                                unique(NAME_MAX),
                                List.of(line(reis, chars(QUANTITY_MAX))),
                                chars(INSTRUCTIONS_MAX)));

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
    }

    @Test
    void createAcceptsFiftyIngredients() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(unique(30), lines(client, INGREDIENTS_MAX), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
        assertThat(response.json().path("ingredients")).hasSize(INGREDIENTS_MAX);
    }

    @Test
    void createRejectsNameOverTheLimitAsTooLong() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.post("/api/recipes", body(unique(NAME_MAX + 1), oneLine(client), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("name", "TOO_LONG")).as(response.toString()).isTrue();
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void createRejectsInstructionsOverTheLimitAsTooLong() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(unique(30), oneLine(client), chars(INSTRUCTIONS_MAX + 1)));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("instructions", "TOO_LONG"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void createRejectsQuantityOverTheLimitAsTooLongOnIngredients() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(unique(30), List.of(line(reis, chars(QUANTITY_MAX + 1))), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("ingredients", "TOO_LONG"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void createRejectsMoreThanFiftyIngredientsAsTooMany() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(unique(30), lines(client, INGREDIENTS_MAX + 1), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("ingredients", "TOO_MANY"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    // PUT

    @Test
    void editAcceptsNameQuantityAndInstructionsExactlyAtTheLimit() {
        ApiClient client = TestAccount.register(port).client();
        long id = existingRecipe(client);
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(
                                unique(NAME_MAX),
                                List.of(line(reis, chars(QUANTITY_MAX))),
                                chars(INSTRUCTIONS_MAX)));

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
    }

    @Test
    void editAcceptsFiftyIngredients() {
        ApiClient client = TestAccount.register(port).client();
        long id = existingRecipe(client);

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(unique(30), lines(client, INGREDIENTS_MAX), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(response.json().path("ingredients")).hasSize(INGREDIENTS_MAX);
    }

    @Test
    void editRejectsNameOverTheLimitAndKeepsTheRecipe() {
        ApiClient client = TestAccount.register(port).client();
        long id = existingRecipe(client);
        String before = client.get("/api/recipes/" + id).body();

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(unique(NAME_MAX + 1), oneLine(client), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("name", "TOO_LONG")).as(response.toString()).isTrue();
        assertThat(client.get("/api/recipes/" + id).body()).isEqualTo(before);
    }

    @Test
    void editRejectsInstructionsOverTheLimitAndKeepsTheRecipe() {
        ApiClient client = TestAccount.register(port).client();
        long id = existingRecipe(client);
        String before = client.get("/api/recipes/" + id).body();

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(unique(30), oneLine(client), chars(INSTRUCTIONS_MAX + 1)));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("instructions", "TOO_LONG"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes/" + id).body()).isEqualTo(before);
    }

    @Test
    void editRejectsQuantityOverTheLimitAndKeepsTheRecipe() {
        ApiClient client = TestAccount.register(port).client();
        long id = existingRecipe(client);
        String before = client.get("/api/recipes/" + id).body();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(unique(30), List.of(line(reis, chars(QUANTITY_MAX + 1))), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("ingredients", "TOO_LONG"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes/" + id).body()).isEqualTo(before);
    }

    @Test
    void editRejectsMoreThanFiftyIngredientsAndKeepsTheRecipe() {
        ApiClient client = TestAccount.register(port).client();
        long id = existingRecipe(client);
        String before = client.get("/api/recipes/" + id).body();

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(unique(30), lines(client, INGREDIENTS_MAX + 1), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("ingredients", "TOO_MANY"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes/" + id).body()).isEqualTo(before);
    }
}
