package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Test-first acceptance of the portable and private adaptive-cooking contract (issue #643). */
@ApiTest
@TestPropertySource(properties = "jausi.recipe-import.enabled=true")
class AdaptiveCookingRecipeApiTest {
    @LocalServerPort int port;
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String PREVIEW = "/api/v1/recipe-imports/preview";
    private static final String CONFIRM = "/api/v1/recipe-imports";

    static ObjectNode portable() {
        return (ObjectNode)
                JSON.readTree(
                        """
                        {
                          "schemaVersion":"1.1","name":"Testpfanne","language":"de",
                          "servings":2,"preparationMinutes":20,
                          "ingredients":[{"name":"Hühnerfleisch","quantity":"250 g"},{"name":"Reis","quantity":"140 g"}],
                          "steps":["Hühnerfleisch anbraten.","Reis dazu servieren."],
                          "stepDetails":[{
                            "stepIndex":0,"details":"Fleisch in zwei Portionen braten.",
                            "beginner":"Die Stücke zunächst nicht wenden.",
                            "readyWhen":"Die Oberfläche ist gebräunt.",
                            "commonMistakes":"Nicht zu dicht in die Pfanne legen.",
                            "durationMinutes":6,"heat":"medium-high"
                          }],
                          "variants":[
                            {"kind":"vegetarian","servings":2,"preparationMinutes":12,
                             "ingredients":[{"name":"Ei","quantity":"3 Stück"},{"name":"Reis","quantity":"140 g"}],
                             "steps":["Das Ei vollständig stocken lassen.","Mit Reis servieren."],
                             "stepDetails":[{"stepIndex":0,"durationMinutes":3,"heat":"medium"}]},
                            {"kind":"vegan","servings":3,"preparationMinutes":25,
                             "ingredients":[{"name":"Champignon","quantity":"400 g"},{"name":"Kichererbsen","quantity":"160 g"}],
                             "steps":["Champignon braten.","Kichererbsen zugeben.","Servieren."],
                             "stepDetails":[{"stepIndex":1,"details":"Beides zusammen erhitzen.",
                               "beginner":"Mit einem Pfannenwender umrühren.","durationMinutes":8,
                               "heat":"low","readyWhen":"Alles ist heiß.","commonMistakes":"Nicht anbrennen lassen."}]}
                          ]
                        }
                        """);
    }

    static ObjectNode confirmation(JsonNode recipe) {
        var request = JSON.createObjectNode().put("requestId", UUID.randomUUID().toString());
        request.set("recipe", recipe);
        return request;
    }

    private static JsonNode variant(JsonNode container, String kind) {
        for (JsonNode value : container.path("variants")) {
            if (kind.equals(value.path("kind").asString())) return value;
        }
        throw new AssertionError("Variant not found: " + kind + " in " + container);
    }

    private static ObjectNode copyInput(JsonNode recipe) {
        var input = JSON.createObjectNode();
        for (String field :
                List.of("name", "ingredients", "instructions", "servings", "preparationMinutes")) {
            if (recipe.has(field)) input.set(field, recipe.path(field));
        }
        return input;
    }

    static void assertAdaptive(JsonNode response) {
        JsonNode cooking = response.path("cooking");
        assertThat(cooking.isObject()).isTrue();
        assertThat(cooking.path("stepDetails")).hasSize(1);
        assertThat(cooking.path("stepDetails").get(0).path("stepIndex").asInt()).isZero();
        assertThat(cooking.path("stepDetails").get(0).path("durationMinutes").asInt()).isEqualTo(6);
        assertThat(cooking.path("stepDetails").get(0).path("heat").asString())
                .isEqualTo("medium-high");
        assertThat(cooking.path("stepDetails").get(0).path("beginner").asString())
                .isEqualTo("Die Stücke zunächst nicht wenden.");
        assertThat(cooking.path("variants")).hasSize(2);
        JsonNode vegan = variant(cooking, "vegan");
        assertThat(vegan.path("servings").asInt()).isEqualTo(3);
        assertThat(vegan.path("preparationMinutes").asInt()).isEqualTo(25);
        assertThat(vegan.path("steps")).isEqualTo(portable().path("variants").get(1).path("steps"));
        List<String> lines = new ArrayList<>();
        for (JsonNode line : vegan.path("ingredients")) {
            assertThat(line.path("ingredientId").asLong()).isPositive();
            lines.add(line.path("name").asString() + "|" + line.path("quantity").asString());
        }
        assertThat(lines).containsExactly("Champignon|400 g", "Kichererbsen|160 g");
        assertThat(vegan.path("stepDetails").get(0).path("stepIndex").asInt()).isEqualTo(1);
        assertThat(vegan.path("stepDetails").get(0).path("durationMinutes").asInt()).isEqualTo(8);
        assertThat(vegan.path("stepDetails").get(0).path("readyWhen").asString())
                .isEqualTo("Alles ist heiß.");
        assertThat(
                        variant(cooking, "vegetarian")
                                .path("ingredients")
                                .get(0)
                                .path("name")
                                .asString())
                .isEqualTo("Ei");
    }

    @Test
    void portable11ResolvesEachVariantAndRoundTripsPrivateRecipeWithoutWritingOnPreview() {
        ApiClient owner = TestAccount.register(port).client();
        ApiClient stranger = TestAccount.register(port).client();
        ApiResponse preview = owner.post(PREVIEW, portable());
        assertThat(preview.status()).as(preview.toString()).isEqualTo(200);
        assertThat(preview.json().path("ready").asBoolean()).isTrue();
        assertThat(preview.json().path("mappings")).hasSize(2);
        assertThat(preview.json().path("variantMappings")).hasSize(2);
        for (JsonNode group : preview.json().path("variantMappings")) {
            assertThat(group.path("kind").asString()).isIn("vegan", "vegetarian");
            assertThat(group.path("mappings")).hasSize(2);
            for (JsonNode mapping : group.path("mappings"))
                assertThat(mapping.path("status").asString()).isEqualTo("RESOLVED");
        }
        assertThat(owner.get("/api/recipes").json()).isEmpty();
        var confirmation = confirmation(preview.json().path("recipe"));
        var saved = owner.post(CONFIRM, confirmation);
        assertThat(saved.status()).as(saved.toString()).isEqualTo(200);
        assertAdaptive(saved.json());
        long id = saved.json().path("id").asLong();
        String path = "/api/recipes/" + id;
        assertThat(owner.post(CONFIRM, confirmation).json()).isEqualTo(saved.json());
        assertThat(owner.get("/api/recipes").json()).hasSize(1);
        assertAdaptive(owner.get(path).json());
        assertThat(stranger.get(path).status()).isEqualTo(404);
        assertThat(stranger.get(CONFIRM + "/" + id + "/export").status()).isEqualTo(404);

        var exported = owner.get(CONFIRM + "/" + id + "/export");
        assertThat(exported.status()).as(exported.toString()).isEqualTo(200);
        var document = exported.json();
        assertThat(document.path("schemaVersion").asString()).isEqualTo("1.1");
        assertThat(document.path("steps")).isEqualTo(portable().path("steps"));
        assertThat(document.path("stepDetails")).isEqualTo(portable().path("stepDetails"));
        for (String kind : List.of("vegetarian", "vegan")) {
            var original = variant(portable(), kind);
            var roundTrip = variant(document, kind);
            assertThat(roundTrip.path("steps")).isEqualTo(original.path("steps"));
            JsonNode originalDetails = original.path("stepDetails");
            JsonNode exportedDetails = roundTrip.path("stepDetails");
            assertThat(exportedDetails).hasSize(originalDetails.size());
            for (int i = 0; i < originalDetails.size(); i++) {
                for (String field : originalDetails.get(i).propertyNames()) {
                    assertThat(exportedDetails.get(i).path(field))
                            .isEqualTo(originalDetails.get(i).path(field));
                }
            }
            assertThat(roundTrip.path("servings")).isEqualTo(original.path("servings"));
            for (int i = 0; i < original.path("ingredients").size(); i++) {
                assertThat(roundTrip.path("ingredients").get(i).path("quantity"))
                        .isEqualTo(original.path("ingredients").get(i).path("quantity"));
                assertThat(roundTrip.path("ingredients").get(i).path("ingredientId").asLong())
                        .isPositive();
            }
        }
        var copyPreview = stranger.post(PREVIEW, document);
        assertThat(copyPreview.status()).isEqualTo(200);
        assertThat(copyPreview.json().path("ready").asBoolean()).isTrue();
        var reimport = stranger.post(CONFIRM, confirmation(copyPreview.json().path("recipe")));
        assertThat(reimport.status()).isEqualTo(200);
        assertAdaptive(reimport.json());
    }

    @Test
    void unresolvedVariantCannotBeConfirmedEvenWhenBaseAndOtherVariantResolve() {
        ApiClient client = TestAccount.register(port).client();
        var recipe = portable();
        ((ObjectNode) recipe.path("variants").get(1).path("ingredients").get(0))
                .put("name", "Synthetic missing ingredient xyz123");
        var preview = client.post(PREVIEW, recipe);
        assertThat(preview.status()).as(preview.toString()).isEqualTo(200);
        assertThat(preview.json().path("ready").asBoolean()).isFalse();
        assertThat(preview.json().path("mappings").get(0).path("status").asString())
                .isEqualTo("RESOLVED");
        for (JsonNode group : preview.json().path("variantMappings")) {
            if ("vegan".equals(group.path("kind").asString()))
                assertThat(group.path("mappings").get(0).path("status").asString())
                        .isEqualTo("UNRESOLVED");
        }
        assertThat(client.post(CONFIRM, confirmation(recipe)).status()).isEqualTo(400);
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void invalidVersionStepIndexesDuplicateKindsAndInvalidTimerCannotBeImported() {
        ApiClient client = TestAccount.register(port).client();
        List<ObjectNode> malformed = new ArrayList<>();
        malformed.add(portable().put("schemaVersion", "1.0"));
        var index = portable();
        ((ObjectNode) index.path("stepDetails").get(0)).put("stepIndex", 2);
        malformed.add(index);
        var varIndex = portable();
        ((ObjectNode) varIndex.path("variants").get(1).path("stepDetails").get(0))
                .put("stepIndex", -1);
        malformed.add(varIndex);
        var duplicate = portable();
        ((ObjectNode) duplicate.path("variants").get(1)).put("kind", "vegetarian");
        malformed.add(duplicate);
        var wrongKind = portable();
        ((ObjectNode) wrongKind.path("variants").get(1)).put("kind", "pescetarian");
        malformed.add(wrongKind);
        var timer = portable();
        ((ObjectNode) timer.path("stepDetails").get(0)).put("durationMinutes", 181);
        malformed.add(timer);
        var badHeat = portable();
        ((ObjectNode) badHeat.path("stepDetails").get(0)).put("heat", "very-hot");
        malformed.add(badHeat);
        for (ObjectNode candidate : malformed) {
            assertThat(client.post(PREVIEW, candidate).status())
                    .as(candidate.toString())
                    .isEqualTo(400);
            assertThat(client.post(CONFIRM, confirmation(candidate)).status())
                    .as(candidate.toString())
                    .isEqualTo(400);
        }
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void legacyPutWithUnchangedInstructionsCannotSilentlyEraseEnrichmentButNullClears() {
        ApiClient client = TestAccount.register(port).client();
        var imported = client.post(CONFIRM, confirmation(portable()));
        assertThat(imported.status()).as(imported.toString()).isEqualTo(200);
        var saved = imported.json();
        assertAdaptive(saved);
        long id = saved.path("id").asLong();
        String path = "/api/recipes/" + id;
        var legacy = copyInput(saved).put("name", "Umbenannte Testpfanne");
        assertThat(legacy.has("cooking")).isFalse();
        var edited = client.put(path, legacy);
        assertThat(edited.status()).as(edited.toString()).isEqualTo(200);
        assertThat(edited.json().path("name").asString()).isEqualTo("Umbenannte Testpfanne");
        assertAdaptive(edited.json());
        assertAdaptive(client.get(path).json());

        // The richer REST representation is itself writable; validation is not only at import.
        var enriched = copyInput(edited.json());
        enriched.set("cooking", edited.json().path("cooking"));
        var created = client.post("/api/recipes", enriched.put("name", "Kopie der Testpfanne"));
        assertThat(created.status()).as(created.toString()).isEqualTo(201);
        assertAdaptive(created.json());

        var bad = (ObjectNode) edited.json().path("cooking").deepCopy();
        ((ObjectNode) bad.path("stepDetails").get(0)).put("stepIndex", 99);
        legacy.set("cooking", bad);
        assertThat(client.put(path, legacy).status()).isEqualTo(400);
        assertAdaptive(client.get(path).json());
        legacy.putNull("cooking");
        var cleared = client.put(path, legacy);
        assertThat(cleared.status()).as(cleared.toString()).isEqualTo(200);
        assertThat(cleared.json().hasNonNull("cooking")).isFalse();
        assertThat(
                        client.get(CONFIRM + "/" + id + "/export")
                                .json()
                                .path("schemaVersion")
                                .asString())
                .isEqualTo("1.0");
    }

    @Test
    void unenhancedLegacyRecipeStillImportsEditsAndExportsAs10() {
        ApiClient client = TestAccount.register(port).client();
        var raw =
                JSON.readTree(
                        """
                        {"schemaVersion":"1.0","language":"de","name":"Legacyreis",
                        "ingredients":[{"name":"Reis","quantity":"100 g"}],
                        "steps":["Reis kochen.","Servieren."]}
                        """);
        var preview = client.post(PREVIEW, raw);
        assertThat(preview.status()).isEqualTo(200);
        assertThat(preview.json().path("ready").asBoolean()).isTrue();
        var imported = client.post(CONFIRM, confirmation(preview.json().path("recipe")));
        assertThat(imported.status()).isEqualTo(200);
        assertThat(imported.json().hasNonNull("cooking")).isFalse();
        String path = "/api/recipes/" + imported.json().path("id").asLong();
        var legacy = copyInput(imported.json()).put("instructions", "Reis kochen.\nWürzen.");
        var edited = client.put(path, legacy);
        assertThat(edited.status()).isEqualTo(200);
        assertThat(edited.json().path("instructions").asString())
                .isEqualTo("Reis kochen.\nWürzen.");
        assertThat(
                        client.get(CONFIRM + "/" + imported.json().path("id").asLong() + "/export")
                                .json()
                                .path("schemaVersion")
                                .asString())
                .isEqualTo("1.0");
    }
}
