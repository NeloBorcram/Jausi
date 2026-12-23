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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/** US-19 "Rezept löschen" (issue #8): DELETE /api/recipes/{id}; the confirmation is a UI matter. */
@ApiTest
class RecipeDeleteTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void ak2_deletedRecipeIsGoneFromArchiveButItsIngredientsStayInTheCatalog() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long keep = create(client, body("Eierreis", List.of(line(reis, null)), "Braten."));
        long id = create(client, body("Tomatenreis", List.of(line(reis, "200 g")), "Kochen."));
        Long catalogBefore = jdbc.queryForObject("select count(*) from ingredient", Long.class);

        ApiResponse response = client.delete("/api/recipes/" + id);

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
        assertThat(RecipeApi.recipeNames(client.get("/api/recipes").json()))
                .containsExactly("Eierreis");
        assertThat(client.get("/api/recipes/" + id).status()).isEqualTo(404);
        assertThat(client.get("/api/recipes/" + keep).status()).isEqualTo(200);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from recipe_ingredient where recipe_id = ?",
                                Long.class,
                                id))
                .isZero();
        assertThat(jdbc.queryForObject("select count(*) from ingredient", Long.class))
                .isEqualTo(catalogBefore);
        assertThat(ingredientId(client, "Reis")).isEqualTo(reis);
    }

    @Test
    void ak2_nameOfDeletedRecipeCanBeUsedAgain() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));
        assertThat(client.delete("/api/recipes/" + id).status()).isEqualTo(204);

        ApiResponse again =
                client.post("/api/recipes", body("Tomatenreis", List.of(line(reis, null)), "Neu."));

        assertThat(again.status()).as(again.toString()).isEqualTo(201);
    }

    @Test
    void deletingTwiceIsNotFound() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));
        assertThat(client.delete("/api/recipes/" + id).status()).isEqualTo(204);

        ApiResponse second = client.delete("/api/recipes/" + id);

        assertThat(second.status()).as(second.toString()).isEqualTo(404);
        assertThat(second.errorCode()).isEqualTo("NOT_FOUND");
    }

    @Test
    void deleteWithoutSessionIsUnauthenticated() {
        ApiResponse response = new ApiClient(port).delete("/api/recipes/1");

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void deleteWithoutCsrfTokenIsForbiddenAndKeepsTheRecipe() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response = client.send("DELETE", "/api/recipes/" + id, null, false);

        assertThat(response.status()).as(response.toString()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(client.get("/api/recipes/" + id).status()).isEqualTo(200);
    }
}
