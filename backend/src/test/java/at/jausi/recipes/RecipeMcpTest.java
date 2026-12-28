package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.account.RecipeIntegrationAccess;
import at.jausi.catalog.IngredientCatalog;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class RecipeMcpTest {
    private final JsonMapper json = JsonMapper.builder().build();
    private final RecipeIntegrationAccess access = mock(RecipeIntegrationAccess.class);
    private final RecipeMcpController controller =
            new RecipeMcpController(
                    access,
                    mock(IngredientCatalog.class),
                    mock(RecipeService.class),
                    mock(RecipeImportService.class),
                    mock(CatalogRecipeService.class),
                    json);

    @Test
    void listOnlyShowsToolsAuthorizedByGrantAndNeverPublishing() {
        when(access.authenticate("Bearer test"))
                .thenReturn(
                        new RecipeIntegrationAccess.Authorization(
                                1, List.of(RecipeIntegrationAccess.INGREDIENTS)));
        var response =
                controller.handle(
                        "Bearer test",
                        null,
                        null,
                        null,
                        null,
                        json.readTree(
                                """
                                {"jsonrpc":"2.0","id":1,"method":"tools/list"}
                                """));
        String result = json.writeValueAsString(response.getBody());
        assertThat(result)
                .contains("search_ingredients")
                .doesNotContain("create_personal_recipe", "propose_catalog_recipe", "publish");
    }

    @Test
    void notificationCannotInvokeAWriteTool() {
        when(access.authenticate("Bearer test"))
                .thenReturn(
                        new RecipeIntegrationAccess.Authorization(
                                1, List.of(RecipeIntegrationAccess.WRITE)));
        var response =
                controller.handle(
                        "Bearer test",
                        null,
                        null,
                        null,
                        null,
                        json.readTree(
                                """
                                {"jsonrpc":"2.0","method":"tools/call","params":{"name":"create_personal_recipe","arguments":{}}}
                                """));
        assertThat(response.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void originAndModernHeaderMismatchAreRejected() {
        when(access.authenticate("Bearer test"))
                .thenReturn(
                        new RecipeIntegrationAccess.Authorization(
                                1, List.of(RecipeIntegrationAccess.READ)));
        var request =
                json.readTree(
                        """
                        {"jsonrpc":"2.0","id":"a","method":"tools/list",
                          "params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28"}}}
                        """);
        assertThat(
                        controller
                                .handle(
                                        "Bearer test",
                                        "https://untrusted.invalid",
                                        null,
                                        null,
                                        null,
                                        request)
                                .getStatusCode()
                                .value())
                .isEqualTo(403);
        assertThat(
                        controller
                                .handle(
                                        "Bearer test",
                                        null,
                                        "2026-07-28",
                                        "tools/call",
                                        null,
                                        request)
                                .getStatusCode()
                                .value())
                .isEqualTo(400);
    }
}
