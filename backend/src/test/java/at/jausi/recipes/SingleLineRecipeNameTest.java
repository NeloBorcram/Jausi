package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * Recipe names are single-line: tabs and line breaks are invalid characters (instructions may keep
 * them).
 */
@ApiTest
class SingleLineRecipeNameTest {
    @LocalServerPort int port;

    @ParameterizedTest
    @ValueSource(strings = {"Tomaten\treis", "Tomaten\nreis", "Tomaten\r\nreis", "Tomaten\rreis"})
    void nameWithTabOrLineBreakIsRejectedAsInvalidCharacters(String name) {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post("/api/recipes", body(name, List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("name", "INVALID_CHARACTERS"))
                .as(response.toString())
                .isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"Erst kochen.\nDann essen.", "Schritt 1:\tReis"})
    void instructionsMayKeepLineBreaksAndTabs(String instructions) {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body("Tomatenreis", List.of(line(reis, null)), instructions));

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
    }
}
