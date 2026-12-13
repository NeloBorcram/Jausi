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

/** US-06 "Rezept bearbeiten" (issue #7): PUT /api/recipes/{id}. */
@ApiTest
class RecipeEditTest {
    @LocalServerPort int port;

    @Test
    void ak1_changedInstructionsAreVisibleWhenOpenedAgain() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Alt."));

        ApiResponse saved =
                client.put(
                        "/api/recipes/" + id,
                        body("Tomatenreis", List.of(line(reis, null)), "Neu und besser."));

        assertThat(saved.status()).as(saved.toString()).isEqualTo(200);
        assertThat(saved.json().path("instructions").asString()).isEqualTo("Neu und besser.");
        assertThat(client.get("/api/recipes/" + id).json().path("instructions").asString())
                .isEqualTo("Neu und besser.");
    }

    @Test
    void ak2_ingredientsAreReplacedCompletelyWithQuantities() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long tomate = ingredientId(client, "Tomate");
        long zwiebel = ingredientId(client, "Zwiebel");
        long id =
                create(
                        client,
                        body(
                                "Tomatenreis",
                                List.of(line(reis, null), line(tomate, null)),
                                "Kochen."));

        ApiResponse saved =
                client.put(
                        "/api/recipes/" + id,
                        body(
                                "Tomatenreis",
                                List.of(line(reis, "200 g"), line(zwiebel, null)),
                                "Kochen."));

        assertThat(saved.status()).as(saved.toString()).isEqualTo(200);
        JsonNode ingredients = client.get("/api/recipes/" + id).json().path("ingredients");
        List<String> lines = new ArrayList<>();
        for (JsonNode ingredient : ingredients) {
            lines.add(
                    ingredient.path("name").asString()
                            + "|"
                            + ingredient.path("quantity").asString(""));
        }
        assertThat(lines).containsExactlyInAnyOrder("Reis|200 g", "Zwiebel|");
    }

    @Test
    void ak2_editedRecipeStaysOneRecipeInTheArchive() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        client.put(
                "/api/recipes/" + id,
                body("Tomatenreis", List.of(line(reis, "1 Tasse")), "Kochen."));

        JsonNode archive = client.get("/api/recipes").json();
        assertThat(archive).hasSize(1);
        assertThat(archive.get(0).path("id").asLong()).isEqualTo(id);
    }

    @Test
    void ak3_emptyNameIsRejectedAndNothingIsChanged() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response =
                client.put("/api/recipes/" + id, body("", List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("name", "REQUIRED")).as(response.toString()).isTrue();
        assertThat(client.get("/api/recipes/" + id).json().path("name").asString())
                .isEqualTo("Tomatenreis");
    }

    @Test
    void ak3_noIngredientsAndNoInstructionsAreRejected() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response = client.put("/api/recipes/" + id, body("Tomatenreis", List.of(), ""));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("ingredients", "REQUIRED"))
                .as(response.toString())
                .isTrue();
        assertThat(response.hasFieldError("instructions", "REQUIRED"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak3_duplicateIngredientIsRejected() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body(
                                "Tomatenreis",
                                List.of(line(reis, null), line(reis, "1 kg")),
                                "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("ingredients", "DUPLICATE"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak3_ingredientNotInCatalogIsRejected() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body("Tomatenreis", List.of(line(999_999_999L, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("ingredients", "NOT_IN_CATALOG"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak3_renamingToTheNameOfAnotherRecipeIgnoringCaseIsRejected() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        create(client, body("Eierreis", List.of(line(reis, null)), "Braten."));
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body("EIERREIS", List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(409);
        assertThat(response.errorCode()).isEqualTo("CONFLICT");
        assertThat(response.hasFieldError("name", "ALREADY_EXISTS"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes/" + id).json().path("name").asString())
                .isEqualTo("Tomatenreis");
    }

    @Test
    void ak3_savingARecipeWithItsOwnNameInOtherCaseIsAllowed() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response =
                client.put(
                        "/api/recipes/" + id,
                        body("tomatenreis", List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(response.json().path("name").asString()).isEqualTo("tomatenreis");
    }

    @Test
    void unknownRecipeIsNotFound() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.put(
                        "/api/recipes/999999999",
                        body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(404);
        assertThat(response.errorCode()).isEqualTo("NOT_FOUND");
    }

    @Test
    void editWithoutSessionIsUnauthenticated() {
        ApiResponse response =
                new ApiClient(port)
                        .put(
                                "/api/recipes/1",
                                body("Tomatenreis", List.of(line(1, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }
}
