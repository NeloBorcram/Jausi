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
import at.jausi.support.TwoAccounts;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * api/openapi.yaml 0.7.0: optional servings (1-99) and preparationMinutes (1-1440) on POST/PUT
 * /api/recipes. Responses always carry both (null when not set); PUT replaces the whole recipe, so
 * a missing value clears it. Invalid values are 400 VALIDATION, reason OUT_OF_RANGE on the field.
 * Values are read through JSON so the tests compile before the fields exist.
 */
@ApiTest
class RecipeServingsTimeTest {
    @LocalServerPort int port;

    private static Map<String, Object> with(
            ApiClient client, String name, Object servings, Object minutes) {
        Map<String, Object> body =
                new LinkedHashMap<>(
                        body(name, List.of(line(ingredientId(client, "Reis"), null)), "Kochen."));
        if (servings != MISSING) {
            body.put("servings", servings);
        }
        if (minutes != MISSING) {
            body.put("preparationMinutes", minutes);
        }
        return body;
    }

    private static final Object MISSING = new Object();

    private static void assertValues(JsonNode recipe, Integer servings, Integer minutes) {
        assertThat(recipe.has("servings")).as("servings present: " + recipe).isTrue();
        assertThat(recipe.has("preparationMinutes"))
                .as("preparationMinutes present: " + recipe)
                .isTrue();
        assertThat(recipe.path("servings").isNull() ? null : recipe.path("servings").asInt())
                .isEqualTo(servings);
        assertThat(
                        recipe.path("preparationMinutes").isNull()
                                ? null
                                : recipe.path("preparationMinutes").asInt())
                .isEqualTo(minutes);
    }

    // create and read

    @Test
    void createWithValuesReturnsThemAndTheyAreReadBack() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse created = client.post("/api/recipes", with(client, "Kaiserschmarrn", 4, 40));

        assertThat(created.status()).as(created.toString()).isEqualTo(201);
        assertValues(created.json(), 4, 40);
        long id = created.json().path("id").asLong();
        assertValues(client.get("/api/recipes/" + id).json(), 4, 40);
        assertValues(client.get("/api/recipes").json().get(0), 4, 40);
    }

    @Test
    void createWithoutValuesAnswersNullWhenOmittedOrNull() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse omitted = client.post("/api/recipes", with(client, "Ohne", MISSING, MISSING));
        ApiResponse nulls = client.post("/api/recipes", with(client, "Mit null", null, null));

        assertThat(omitted.status()).as(omitted.toString()).isEqualTo(201);
        assertThat(nulls.status()).as(nulls.toString()).isEqualTo(201);
        assertValues(omitted.json(), null, null);
        assertValues(nulls.json(), null, null);
        for (JsonNode recipe : client.get("/api/recipes").json()) {
            assertValues(recipe, null, null);
        }
    }

    @Test
    void oneValueCanBeSetWithoutTheOther() {
        ApiClient client = TestAccount.register(port).client();

        long id = create(client, with(client, "Nur Portionen", 2, MISSING));
        long other = create(client, with(client, "Nur Zeit", MISSING, 15));

        assertValues(client.get("/api/recipes/" + id).json(), 2, null);
        assertValues(client.get("/api/recipes/" + other).json(), null, 15);
    }

    @Test
    void limitsAreAcceptedExactly() {
        ApiClient client = TestAccount.register(port).client();

        long low = create(client, with(client, "Minimum", 1, 1));
        long high = create(client, with(client, "Maximum", 99, 1440));

        assertValues(client.get("/api/recipes/" + low).json(), 1, 1);
        assertValues(client.get("/api/recipes/" + high).json(), 99, 1440);
    }

    // edit

    @Test
    void putSetsChangesAndClearsByOmitting() {
        ApiClient client = TestAccount.register(port).client();
        long id = create(client, with(client, "Wandel", MISSING, MISSING));

        ApiResponse set = client.put("/api/recipes/" + id, with(client, "Wandel", 4, 40));
        assertThat(set.status()).as(set.toString()).isEqualTo(200);
        assertValues(set.json(), 4, 40);

        ApiResponse changed = client.put("/api/recipes/" + id, with(client, "Wandel", 6, 90));
        assertThat(changed.status()).as(changed.toString()).isEqualTo(200);
        assertValues(client.get("/api/recipes/" + id).json(), 6, 90);

        ApiResponse oneCleared =
                client.put("/api/recipes/" + id, with(client, "Wandel", 6, MISSING));
        assertThat(oneCleared.status()).as(oneCleared.toString()).isEqualTo(200);
        assertValues(client.get("/api/recipes/" + id).json(), 6, null);

        ApiResponse cleared = client.put("/api/recipes/" + id, with(client, "Wandel", null, null));
        assertThat(cleared.status()).as(cleared.toString()).isEqualTo(200);
        assertValues(client.get("/api/recipes/" + id).json(), null, null);
    }

    @Test
    void putWithoutTheFieldsClearsStoredValues() {
        ApiClient client = TestAccount.register(port).client();
        long id = create(client, with(client, "Voll", 4, 40));

        ApiResponse saved =
                client.put("/api/recipes/" + id, with(client, "Voll", MISSING, MISSING));

        assertThat(saved.status()).as(saved.toString()).isEqualTo(200);
        assertValues(saved.json(), null, null);
        assertValues(client.get("/api/recipes/" + id).json(), null, null);
    }

    // invalid values

    @Test
    void createRejectsServingsOutOfRangeAndSavesNothing() {
        ApiClient client = TestAccount.register(port).client();

        for (int invalid : new int[] {0, -1, 100}) {
            ApiResponse response =
                    client.post("/api/recipes", with(client, "Ungueltig", invalid, MISSING));
            assertThat(response.status())
                    .as("servings " + invalid + ": " + response)
                    .isEqualTo(400);
            assertThat(response.errorCode()).isEqualTo("VALIDATION");
            assertThat(response.hasFieldError("servings", "OUT_OF_RANGE"))
                    .as(response.toString())
                    .isTrue();
        }
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void createRejectsMinutesOutOfRangeAndSavesNothing() {
        ApiClient client = TestAccount.register(port).client();

        for (int invalid : new int[] {0, -5, 1441}) {
            ApiResponse response =
                    client.post("/api/recipes", with(client, "Ungueltig", MISSING, invalid));
            assertThat(response.status()).as("minutes " + invalid + ": " + response).isEqualTo(400);
            assertThat(response.errorCode()).isEqualTo("VALIDATION");
            assertThat(response.hasFieldError("preparationMinutes", "OUT_OF_RANGE"))
                    .as(response.toString())
                    .isTrue();
        }
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void createRejectsNonIntegerValues() {
        ApiClient client = TestAccount.register(port).client();

        for (Object invalid : new Object[] {2.5, "vier", true}) {
            ApiResponse servings =
                    client.post("/api/recipes", with(client, "Krumm", invalid, MISSING));
            ApiResponse minutes =
                    client.post("/api/recipes", with(client, "Krumm", MISSING, invalid));
            assertThat(servings.status())
                    .as("servings " + invalid + ": " + servings)
                    .isEqualTo(400);
            assertThat(servings.errorCode()).isEqualTo("VALIDATION");
            assertThat(minutes.status()).as("minutes " + invalid + ": " + minutes).isEqualTo(400);
            assertThat(minutes.errorCode()).isEqualTo("VALIDATION");
        }
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @Test
    void putRejectsInvalidValuesAndKeepsTheRecipe() {
        ApiClient client = TestAccount.register(port).client();
        long id = create(client, with(client, "Bleibt", 4, 40));

        ApiResponse response = client.put("/api/recipes/" + id, with(client, "Bleibt", 100, 1441));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("servings", "OUT_OF_RANGE"))
                .as(response.toString())
                .isTrue();
        assertThat(response.hasFieldError("preparationMinutes", "OUT_OF_RANGE"))
                .as(response.toString())
                .isTrue();
        assertValues(client.get("/api/recipes/" + id).json(), 4, 40);
    }

    // isolation

    @Test
    void otherAccountCannotReadOrChangeTheValues() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient other = accounts.other().client();
        long id = create(owner, with(owner, "Privat", 4, 40));

        assertThat(other.get("/api/recipes").json()).isEmpty();
        assertThat(other.get("/api/recipes/" + id).status()).isEqualTo(404);
        assertThat(other.put("/api/recipes/" + id, with(other, "Privat", 9, 9)).status())
                .isEqualTo(404);
        assertValues(owner.get("/api/recipes/" + id).json(), 4, 40);
    }
}
