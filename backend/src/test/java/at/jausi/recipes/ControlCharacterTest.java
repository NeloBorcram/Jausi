package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * NUL characters cannot be stored in PostgreSQL text columns: they must be rejected as validation
 * errors (expected reason INVALID_CHARACTERS, to be added to the contract) and never end in a 500.
 */
@ApiTest
class ControlCharacterTest {
    private static final String NUL = "\u0000";

    @LocalServerPort int port;

    @Test
    void recipeNameWithNulIsRejectedAsInvalidCharacters() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body("Tomaten" + NUL + "reis", List.of(line(reis, null)), "Kochen."));

        assertInvalidCharacters(response, "name");
    }

    @Test
    void recipeInstructionsWithNulAreRejectedAsInvalidCharacters() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body("Tomatenreis", List.of(line(reis, null)), "Ko" + NUL + "chen."));

        assertInvalidCharacters(response, "instructions");
    }

    @Test
    void recipeQuantityWithNulIsRejectedAsInvalidCharacters() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body("Tomatenreis", List.of(line(reis, "200" + NUL + " g")), "Kochen."));

        assertInvalidCharacters(response, "ingredients");
    }

    @Test
    void loginWithNulInEmailIsLoginFailedNotServerError() {
        ApiResponse response =
                new ApiClient(port)
                        .post(
                                "/api/session",
                                credentials(
                                        "user" + NUL + "@example.org",
                                        TestAccount.DEFAULT_PASSWORD));

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("LOGIN_FAILED");
    }

    @Test
    void ingredientSearchWithNulIsAnswered200() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.get("/api/ingredients?search=%00");

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(response.json().isArray()).isTrue();
    }

    private static void assertInvalidCharacters(ApiResponse response, String field) {
        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError(field, "INVALID_CHARACTERS"))
                .as(response.toString())
                .isTrue();
    }
}
