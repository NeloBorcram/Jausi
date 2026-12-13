package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.create;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TwoAccounts;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/** NFR-06 "a second account sees nothing", applied to every recipe endpoint. */
@ApiTest
class RecipeIsolationTest {
    private static final String NAME = "Geheimes-Tomatenreis-4711";
    private static final String INSTRUCTIONS = "Geheime-Zubereitung-4711";

    @LocalServerPort int port;

    private long ownerRecipe(TwoAccounts accounts) {
        long reis = ingredientId(accounts.owner().client(), "Reis");
        return create(
                accounts.owner().client(), body(NAME, List.of(line(reis, "200 g")), INSTRUCTIONS));
    }

    @Test
    void archiveOfTheOtherAccountContainsNothingOfTheOwner() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ownerRecipe(accounts);

        accounts.assertOtherSeesNothing("/api/recipes", NAME, INSTRUCTIONS);
        assertThat(accounts.other().client().get("/api/recipes").json()).isEmpty();
    }

    @Test
    void openingTheRecipeOfAnotherAccountIsNotFound() {
        TwoAccounts accounts = TwoAccounts.register(port);
        long id = ownerRecipe(accounts);

        accounts.assertOtherGetsNotFound("/api/recipes/" + id);
        accounts.assertOtherSeesNothing("/api/recipes/" + id, NAME, INSTRUCTIONS);
    }

    @Test
    void editingTheRecipeOfAnotherAccountIsNotFoundAndChangesNothing() {
        TwoAccounts accounts = TwoAccounts.register(port);
        long id = ownerRecipe(accounts);
        long reis = ingredientId(accounts.other().client(), "Reis");

        ApiResponse response =
                accounts.other()
                        .client()
                        .put(
                                "/api/recipes/" + id,
                                body("Uebernommen", List.of(line(reis, null)), "Geaendert."));

        assertThat(response.status()).as(response.toString()).isEqualTo(404);
        assertThat(response.errorCode()).isEqualTo("NOT_FOUND");
        assertThat(
                        accounts.owner()
                                .client()
                                .get("/api/recipes/" + id)
                                .json()
                                .path("name")
                                .asString())
                .isEqualTo(NAME);
    }

    @Test
    void deletingTheRecipeOfAnotherAccountIsNotFoundAndKeepsIt() {
        TwoAccounts accounts = TwoAccounts.register(port);
        long id = ownerRecipe(accounts);

        ApiResponse response = accounts.other().client().delete("/api/recipes/" + id);

        assertThat(response.status()).as(response.toString()).isEqualTo(404);
        assertThat(response.errorCode()).isEqualTo("NOT_FOUND");
        assertThat(accounts.owner().client().get("/api/recipes/" + id).status()).isEqualTo(200);
    }
}
