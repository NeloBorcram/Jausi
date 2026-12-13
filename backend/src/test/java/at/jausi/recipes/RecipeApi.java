package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;

/** Helpers for recipe API tests: catalog lookup and request bodies as in api/openapi.yaml. */
final class RecipeApi {
    private RecipeApi() {}

    /** Real catalog id of the ingredient with exactly this name, looked up through the API. */
    static long ingredientId(ApiClient client, String name) {
        ApiResponse response = client.get("/api/ingredients?search=" + name);
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        for (JsonNode ingredient : response.json()) {
            if (name.equals(ingredient.path("name").asString(""))) {
                return ingredient.path("id").asLong();
            }
        }
        throw new AssertionError("Ingredient not in catalog: " + name);
    }

    static Map<String, Object> line(long ingredientId, String quantity) {
        Map<String, Object> line = new LinkedHashMap<>();
        line.put("ingredientId", ingredientId);
        if (quantity != null) {
            line.put("quantity", quantity);
        }
        return line;
    }

    /** Request body; a null argument leaves the property out entirely. */
    static Map<String, Object> body(
            String name, List<Map<String, Object>> ingredients, String instructions) {
        Map<String, Object> body = new LinkedHashMap<>();
        if (name != null) {
            body.put("name", name);
        }
        if (ingredients != null) {
            body.put("ingredients", new ArrayList<>(ingredients));
        }
        if (instructions != null) {
            body.put("instructions", instructions);
        }
        return body;
    }

    /** Top-level recipe names of an archive response, in order (ingredient names excluded). */
    static List<String> recipeNames(JsonNode archive) {
        List<String> names = new ArrayList<>();
        for (JsonNode recipe : archive) {
            names.add(recipe.path("name").asString());
        }
        return names;
    }

    /** Creates a recipe and returns its id; fails if the API does not answer 201. */
    static long create(ApiClient client, Map<String, Object> body) {
        ApiResponse response = client.post("/api/recipes", body);
        assertThat(response.status()).as(response.toString()).isEqualTo(201);
        return response.json().path("id").asLong();
    }
}
