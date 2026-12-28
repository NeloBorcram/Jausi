package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;

import at.jausi.account.RecipeIntegrationAccess;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;

@ApiTest
class CatalogRecipeApiTest {
    @LocalServerPort int port;
    @MockitoBean RecipeIntegrationAccess access;
    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void unpublishedDraftNeverAppearsAndCopiedRecipeSurvivesArchiving() {
        when(access.catalogEnabled()).thenReturn(true);
        when(access.canEditCatalog(anyLong())).thenReturn(true);
        when(access.canPublishCatalog(anyLong())).thenReturn(false);
        var editor = TestAccount.register(port).client();
        var reader = TestAccount.register(port).client();
        var input =
                json.readTree(
                        """
                        {
                            "de":{"schemaVersion":"1.0","language":"de","name":"Redaktionsreis","servings":2,"ingredients":[{"name":"Reis","quantity":"200 g"}],"steps":["Kochen."]},
                            "en":{"schemaVersion":"1.0","language":"en","name":"Editorial rice","servings":2,"ingredients":[{"name":"Rice","quantity":"200 g"}],"steps":["Cook."]}
                        }
                        """);
        var created = editor.post("/api/v1/catalog/drafts", input);
        assertThat(created.status()).isEqualTo(200);
        String id = created.json().path("id").asString();
        String transition = "/api/v1/catalog/drafts/" + id + "/transition";
        assertThat(reader.get("/api/v1/catalog/recipes").json()).isEmpty();
        assertThat(editor.post(transition, Map.of("action", "REVIEW", "revision", 0)).status())
                .isEqualTo(200);
        assertThat(editor.post(transition, Map.of("action", "PUBLISH", "revision", 1)).status())
                .isEqualTo(403);
        when(access.canPublishCatalog(anyLong())).thenReturn(true);
        assertThat(editor.post(transition, Map.of("action", "PUBLISH", "revision", 0)).status())
                .isEqualTo(409);
        assertThat(editor.post(transition, Map.of("action", "PUBLISH", "revision", 1)).status())
                .isEqualTo(200);
        assertThat(reader.get("/api/v1/catalog/recipes").json().toString())
                .contains("Redaktionsreis");
        var copied = reader.post("/api/v1/catalog/recipes/" + id + "/copy", null);
        assertThat(copied.status()).isEqualTo(200);
        assertThat(reader.post("/api/v1/catalog/recipes/" + id + "/copy", null).json())
                .isEqualTo(copied.json());
        assertThat(editor.post(transition, Map.of("action", "ARCHIVE", "revision", 2)).status())
                .isEqualTo(200);
        assertThat(reader.get("/api/v1/catalog/recipes").json()).isEmpty();
        assertThat(reader.get("/api/recipes").json().toString()).contains("Redaktionsreis");
    }
}
