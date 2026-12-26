package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.create;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** US-04 "Rezept anlegen" (issue #5): POST /api/recipes. */
@ApiTest
class RecipeCreateTest {
    @LocalServerPort int port;

    private static String uniqueName(String base) {
        return base + "-" + UUID.randomUUID();
    }

    @Test
    void ak1_createdRecipeIsReturnedAndAppearsInTheArchive() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long tomate = ingredientId(client, "Tomate");
        String name = uniqueName("Tomatenreis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(
                                name,
                                List.of(line(reis, "200 g"), line(tomate, null)),
                                "Reis kochen, Tomaten unterheben."));

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
        JsonNode recipe = response.json();
        assertThat(recipe.path("id").asLong()).isPositive();
        assertThat(recipe.path("name").asString()).isEqualTo(name);
        assertThat(recipe.path("instructions").asString())
                .isEqualTo("Reis kochen, Tomaten unterheben.");
        assertThat(recipe.path("ingredients")).hasSize(2);

        ApiResponse archive = client.get("/api/recipes");
        assertThat(archive.status()).as(archive.toString()).isEqualTo(200);
        assertThat(RecipeApi.recipeNames(archive.json())).contains(name);
    }

    @Test
    void sharedContractFixtureMatchesTheRealRecipeApi() throws IOException {
        // The frontend transport and recipe-form tests use this synthetic fixture.
        // Verify it against HTTP and the seeded catalogue, not a second fake.
        String fixtureJson = Files.readString(Path.of("../data/test/recipe-api-example.json"));
        JsonNode fixture = JsonMapper.builder().build().readTree(fixtureJson);
        ApiClient client = TestAccount.register(port).client().header("Accept-Language", "de");
        ApiResponse created = client.post("/api/recipes", fixture.path("request"));
        assertThat(created.status()).as(created.toString()).isEqualTo(201);
        JsonNode actual = created.json();
        assertThat(actual.path("id").asLong()).isPositive();
        ObjectNode expected = (ObjectNode) fixture.path("response");
        expected.set("id", actual.path("id"));
        assertThat(actual).isEqualTo(expected);

        ApiResponse invalid = client.post("/api/recipes", fixture.path("invalidRequest"));
        assertThat(invalid.status()).as(invalid.toString()).isEqualTo(400);
        assertThat(invalid.json()).isEqualTo(fixture.path("validationResponse"));
    }

    @Test
    void ak2_missingNameIsRejectedNamingTheField() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post("/api/recipes", body(null, List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("name", "REQUIRED")).as(response.toString()).isTrue();
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void ak2_blankNameIsRejectedNamingTheField() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post("/api/recipes", body("   ", List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("name", "REQUIRED")).as(response.toString()).isTrue();
    }

    @Test
    void ak2_missingIngredientsAreRejectedNamingTheField() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.post("/api/recipes", body(uniqueName("Leer"), List.of(), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("ingredients", "REQUIRED"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak2_missingInstructionsAreRejectedNamingTheField() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes", body(uniqueName("Ohne"), List.of(line(reis, null)), null));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("instructions", "REQUIRED"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak2_blankInstructionsAreRejectedNamingTheField() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes", body(uniqueName("Leer"), List.of(line(reis, null)), "  "));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("instructions", "REQUIRED"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak2_allFieldsMissingReportEveryField() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.post("/api/recipes", body(null, null, null));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("name", "REQUIRED")).as(response.toString()).isTrue();
        assertThat(response.hasFieldError("ingredients", "REQUIRED"))
                .as(response.toString())
                .isTrue();
        assertThat(response.hasFieldError("instructions", "REQUIRED"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void ak3_sameNameIgnoringCaseAndEdgeWhitespaceIsRejectedAsAlreadyExisting() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        String base = uniqueName("Tomatenreis");
        create(client, body(base, List.of(line(reis, null)), "Kochen."));

        ApiResponse duplicate =
                client.post(
                        "/api/recipes",
                        body(
                                "  " + base.toLowerCase() + " ",
                                List.of(line(reis, null)),
                                "Anders."));

        assertThat(duplicate.status()).as(duplicate.toString()).isEqualTo(409);
        assertThat(duplicate.errorCode()).isEqualTo("CONFLICT");
        assertThat(duplicate.hasFieldError("name", "ALREADY_EXISTS"))
                .as(duplicate.toString())
                .isTrue();
        assertThat(client.get("/api/recipes").json()).hasSize(1);
    }

    @Test
    void ak3_otherAccountMayUseTheSameName() {
        ApiClient first = TestAccount.register(port).client();
        ApiClient second = TestAccount.register(port).client();
        long reis = ingredientId(first, "Reis");
        create(first, body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        ApiResponse response =
                second.post(
                        "/api/recipes", body("Tomatenreis", List.of(line(reis, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
    }

    @Test
    void ak4_sameIngredientTwiceIsRejectedAsDuplicate() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(
                                uniqueName("Doppelt"),
                                List.of(line(reis, "100 g"), line(reis, "200 g")),
                                "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("ingredients", "DUPLICATE"))
                .as(response.toString())
                .isTrue();
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void ingredientNotInCatalogIsRejected() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.post(
                        "/api/recipes",
                        body(
                                uniqueName("Unbekannt"),
                                List.of(line(999_999_999L, null)),
                                "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("ingredients", "NOT_IN_CATALOG"))
                .as(response.toString())
                .isTrue();
    }

    @Test
    void createWithoutSessionIsUnauthenticated() {
        ApiResponse response =
                new ApiClient(port)
                        .post(
                                "/api/recipes",
                                body("Tomatenreis", List.of(line(1, null)), "Kochen."));

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }
}
