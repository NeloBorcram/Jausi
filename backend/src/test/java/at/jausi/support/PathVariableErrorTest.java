package at.jausi.support;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * Path variables that are not numbers (or overflow long) are a client error: 400 VALIDATION, no
 * details.
 */
@ApiTest
class PathVariableErrorTest {
    @LocalServerPort int port;

    private static void assertValidationError(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).as(response.toString()).isEqualTo("VALIDATION");
        JsonNode error = response.json().path("error");
        assertThat(error.has("message")).as(response.body()).isFalse();
        assertThat(response.body())
                .doesNotContain("Exception")
                .doesNotContain("at.jausi")
                .doesNotContain("trace");
    }

    @Test
    void nonNumericRecipeIdAnswers400() {
        ApiClient client = TestAccount.register(port).client();

        assertValidationError(client.get("/api/recipes/abc"));
    }

    @Test
    void overflowingRecipeIdAnswers400() {
        ApiClient client = TestAccount.register(port).client();

        assertValidationError(client.get("/api/recipes/99999999999999999999"));
    }

    @Test
    void nonNumericPantryIngredientIdAnswers400() {
        ApiClient client = TestAccount.register(port).client();

        assertValidationError(client.put("/api/pantry/abc", null));
    }
}
