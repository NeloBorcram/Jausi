package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

@ApiTest
class RecipeIntegrationDisabledTest {
    @LocalServerPort int port;

    @Test
    void fullProductModeDoesNotActivateAnUnapprovedIntegration() {
        var browser = TestAccount.register(port).client();
        assertThat(browser.get("/api/auth/features").json().has("recipeIntegration")).isFalse();
        assertThat(browser.post("/api/v1/recipe-imports/preview", Map.of()).status())
                .isEqualTo(404);
        assertThat(
                        browser.post(
                                        "/api/v1/integration-tokens",
                                        Map.of("scopes", List.of("recipes:write")))
                                .status())
                .isEqualTo(404);
        assertThat(browser.get("/api/v1/catalog/drafts").status()).isEqualTo(404);
        assertThat(browser.get("/api/recipes").status()).isEqualTo(200);
    }
}
