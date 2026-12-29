package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@ApiTest
@TestPropertySource(properties = "jausi.recipe-import.enabled=true")
class RecipeImportApiTest {
    @LocalServerPort int port;
    private final JsonMapper json = JsonMapper.builder().build();

    private JsonNode document(String ingredient) {
        return json.readTree(
                """
                {"schemaVersion":"1.0","name":"Testgericht","language":"de","servings":2,
                "ingredients":[{"name":"%s","quantity":"200 g"}],"steps":["Kochen.","Servieren."]}
                """
                        .formatted(ingredient));
    }

    @Test
    void previewDoesNotWriteAndUnknownIngredientCannotBeSaved() {
        ApiClient client = TestAccount.register(port).client();
        var preview =
                client.post("/api/v1/recipe-imports/preview", document("Nicht vorhandene Zutat"));
        assertThat(preview.status()).isEqualTo(200);
        assertThat(preview.json().path("ready").asBoolean()).isFalse();
        assertThat(client.get("/api/recipes").json()).isEmpty();
        var confirmation = json.createObjectNode().put("requestId", UUID.randomUUID().toString());
        confirmation.set("recipe", document("Nicht vorhandene Zutat"));
        assertThat(client.post("/api/v1/recipe-imports", confirmation).status()).isEqualTo(400);
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void explicitConfirmationIsIdempotentAndExportRemainsPrivate() {
        ApiClient first = TestAccount.register(port).client();
        ApiClient other = TestAccount.register(port).client();
        var preview = first.post("/api/v1/recipe-imports/preview", document("Reis"));
        assertThat(preview.status()).isEqualTo(200);
        assertThat(preview.json().path("ready").asBoolean()).isTrue();
        var confirmation = json.createObjectNode().put("requestId", UUID.randomUUID().toString());
        confirmation.set("recipe", preview.json().path("recipe"));
        var saved = first.post("/api/v1/recipe-imports", confirmation);
        assertThat(saved.status()).isEqualTo(200);
        long id = saved.json().path("id").asLong();
        assertThat(id).isPositive();
        assertThat(first.post("/api/v1/recipe-imports", confirmation).json())
                .isEqualTo(saved.json());
        assertThat(first.get("/api/recipes").json()).hasSize(1);
        assertThat(other.get("/api/v1/recipe-imports/" + id + "/export").status()).isEqualTo(404);
        assertThat(first.get("/api/v1/recipe-imports/" + id + "/export").status()).isEqualTo(200);
    }
}
