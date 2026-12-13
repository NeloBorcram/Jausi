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
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/** US-05 "Archiv und Rezept öffnen" (issue #6): GET /api/recipes and GET /api/recipes/{id}. */
@ApiTest
class RecipeArchiveTest {
    @LocalServerPort int port;

    @Test
    void ak1_archiveIsSortedAlphabeticallyAndIgnoresCreationOrder() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));
        create(client, body("Eierreis", List.of(line(reis, null)), "Braten."));

        ApiResponse response = client.get("/api/recipes");

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(RecipeApi.recipeNames(response.json()))
                .containsExactly("Eierreis", "Tomatenreis");
    }

    @Test
    void ak1_archiveSortIsCaseInsensitive() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        create(client, body("apfelreis", List.of(line(reis, null)), "Kochen."));
        create(client, body("Zimtreis", List.of(line(reis, null)), "Kochen."));
        create(client, body("Bohnenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response = client.get("/api/recipes");

        assertThat(RecipeApi.recipeNames(response.json()))
                .containsExactly("apfelreis", "Bohnenreis", "Zimtreis");
    }

    @Test
    void ak2_archiveReturnsRecipesWithIngredientsAndInstructions() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long tomate = ingredientId(client, "Tomate");
        create(
                client,
                body(
                        "Tomatenreis",
                        List.of(line(reis, "200 g"), line(tomate, null)),
                        "Reis kochen."));

        ApiResponse response = client.get("/api/recipes");

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        JsonNode recipe = response.json().get(0);
        assertThat(recipe.path("instructions").asString()).isEqualTo("Reis kochen.");
        assertThat(recipe.path("ingredients")).hasSize(2);
    }

    @Test
    void ak2_openedRecipeShowsAllRecordedDetails() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long tomate = ingredientId(client, "Tomate");
        long id =
                create(
                        client,
                        body(
                                "Tomatenreis",
                                List.of(line(reis, "200 g"), line(tomate, null)),
                                "Reis kochen, Tomaten unterheben."));

        ApiResponse response = client.get("/api/recipes/" + id);

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        JsonNode recipe = response.json();
        assertThat(recipe.path("id").asLong()).isEqualTo(id);
        assertThat(recipe.path("name").asString()).isEqualTo("Tomatenreis");
        assertThat(recipe.path("instructions").asString())
                .isEqualTo("Reis kochen, Tomaten unterheben.");
        JsonNode ingredients = recipe.path("ingredients");
        assertThat(ingredients).hasSize(2);
        JsonNode rice = findIngredient(ingredients, reis);
        assertThat(rice.path("name").asString()).isEqualTo("Reis");
        assertThat(rice.path("quantity").asString()).isEqualTo("200 g");
        JsonNode tomato = findIngredient(ingredients, tomate);
        assertThat(tomato.path("name").asString()).isEqualTo("Tomate");
        assertThat(tomato.has("quantity")).as("quantity is always present").isTrue();
        assertThat(tomato.path("quantity").isNull()).as("no quantity is null").isTrue();
    }

    @Test
    void ak3_emptyArchiveIsAnEmptyList() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.get("/api/recipes");

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(response.json().isArray()).isTrue();
        assertThat(response.json()).isEmpty();
    }

    @Test
    void unknownRecipeIsNotFound() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.get("/api/recipes/999999999");

        assertThat(response.status()).as(response.toString()).isEqualTo(404);
        assertThat(response.errorCode()).isEqualTo("NOT_FOUND");
    }

    @Test
    void archiveWithoutSessionIsUnauthenticated() {
        ApiResponse response = new ApiClient(port).get("/api/recipes");

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void recipeWithoutSessionIsUnauthenticated() {
        ApiResponse response = new ApiClient(port).get("/api/recipes/1");

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    private static JsonNode findIngredient(JsonNode ingredients, long ingredientId) {
        for (JsonNode ingredient : ingredients) {
            if (ingredient.path("ingredientId").asLong() == ingredientId) {
                return ingredient;
            }
        }
        throw new AssertionError("Ingredient " + ingredientId + " not in " + ingredients);
    }
}
