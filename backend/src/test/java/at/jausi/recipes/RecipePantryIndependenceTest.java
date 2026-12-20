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
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/** US-03 AK 1: removing an ingredient from the pantry leaves the recipes unchanged. */
@ApiTest
class RecipePantryIndependenceTest {
    @LocalServerPort int port;

    @Test
    void removeFromPantry_whenIngredientIsInRecipe_leavesRecipeUnchanged() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long tomate = ingredientId(client, "Tomate");
        long id =
                create(
                        client,
                        body(
                                "Tomatenreis",
                                List.of(line(reis, null), line(tomate, "2 Stück")),
                                "Kochen."));
        client.put("/api/pantry/" + tomate, null);
        JsonNode before = client.get("/api/recipes/" + id).json();

        ApiResponse removed = client.delete("/api/pantry/" + tomate);

        assertThat(removed.status()).as(removed.toString()).isEqualTo(204);
        assertThat(pantryNames(client)).doesNotContain("Tomate");
        assertThat(client.get("/api/recipes/" + id).json()).isEqualTo(before);
        assertThat(before.path("ingredients")).hasSize(2);
    }

    private static List<String> pantryNames(ApiClient client) {
        List<String> names = new ArrayList<>();
        for (JsonNode item : client.get("/api/pantry").json()) {
            names.add(item.path("name").asString(""));
        }
        return names;
    }
}
