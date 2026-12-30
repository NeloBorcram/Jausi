package at.jausi.recipes;

import static at.jausi.recipes.AdaptiveCookingRecipeApiTest.assertAdaptive;
import static at.jausi.recipes.AdaptiveCookingRecipeApiTest.portable;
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
import tools.jackson.databind.node.ObjectNode;

/** Bilingual editorial publication and private copying preserve authored variants. */
@ApiTest
class AdaptiveCatalogRecipeApiTest {
    @LocalServerPort int port;
    @MockitoBean RecipeIntegrationAccess access;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    void draftPublicationAndPrivateCopyPreserveDetailsAndFullVariant() {
        when(access.catalogEnabled()).thenReturn(true);
        when(access.canEditCatalog(anyLong())).thenReturn(true);
        when(access.canPublishCatalog(anyLong())).thenReturn(true);
        var editor = TestAccount.register(port).client();
        var reader = TestAccount.register(port).client();
        var de = portable();
        var en = (ObjectNode) de.deepCopy();
        en.put("name", "Editorial test pan").put("language", "en");
        ((ObjectNode) en.path("ingredients").get(0)).put("name", "Chicken");
        ((ObjectNode) en.path("ingredients").get(1)).put("name", "Rice");
        ((ObjectNode) en.path("variants").get(0).path("ingredients").get(0)).put("name", "Egg");
        ((ObjectNode) en.path("variants").get(0).path("ingredients").get(1)).put("name", "Rice");
        ((ObjectNode) en.path("variants").get(1).path("ingredients").get(0))
                .put("name", "Mushroom");
        ((ObjectNode) en.path("variants").get(1).path("ingredients").get(1))
                .put("name", "Chickpeas");
        // Resolve only actual catalogue ingredients; content is a synthetic fixture.
        var bilingual = JSON.createObjectNode();
        bilingual.set("de", de);
        bilingual.set("en", en);
        // A translation cannot silently change the selected variant's portions or timing.
        for (String field : java.util.List.of("servings", "preparationMinutes")) {
            var mismatch = bilingual.deepCopy();
            ((ObjectNode) mismatch.path("en").path("variants").get(1)).put(field, 4);
            var rejectedDraft = editor.post("/api/v1/catalog/drafts", mismatch);
            assertThat(rejectedDraft.status()).as(rejectedDraft.toString()).isEqualTo(200);
            assertThat(
                            editor.post(
                                            "/api/v1/catalog/drafts/"
                                                    + rejectedDraft.json().path("id").asString()
                                                    + "/transition",
                                            Map.of("action", "REVIEW", "revision", 0))
                                    .status())
                    .isEqualTo(400);
        }
        var draft = editor.post("/api/v1/catalog/drafts", bilingual);
        assertThat(draft.status()).as(draft.toString()).isEqualTo(200);
        String id = draft.json().path("id").asString();
        String transition = "/api/v1/catalog/drafts/" + id + "/transition";
        assertThat(reader.get("/api/v1/catalog/recipes").json()).isEmpty();
        assertThat(editor.post(transition, Map.of("action", "REVIEW", "revision", 0)).status())
                .isEqualTo(200);
        assertThat(editor.post(transition, Map.of("action", "PUBLISH", "revision", 1)).status())
                .isEqualTo(200);
        var copied = reader.post("/api/v1/catalog/recipes/" + id + "/copy", null);
        assertThat(copied.status()).as(copied.toString()).isEqualTo(200);
        assertAdaptive(copied.json());
        assertThat(reader.post("/api/v1/catalog/recipes/" + id + "/copy", null).json())
                .isEqualTo(copied.json());
        assertThat(editor.post(transition, Map.of("action", "ARCHIVE", "revision", 2)).status())
                .isEqualTo(200);
        assertAdaptive(reader.get("/api/recipes/" + copied.json().path("id").asLong()).json());
    }
}
