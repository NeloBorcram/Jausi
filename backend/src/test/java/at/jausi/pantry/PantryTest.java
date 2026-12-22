package at.jausi.pantry;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import at.jausi.support.TwoAccounts;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * US-01, US-02, US-03 (issues #1, #2, #3): /api/pantry per api/openapi.yaml. Catalog ids from
 * data/seed/ingredients.csv: 1 Tomate, 108 Reis, 188 Paprikapulver. The recipe part of US-03 AK 1
 * is covered by the recipes and matching tests.
 */
@ApiTest
class PantryTest {
    private static final long TOMATO = 1;
    private static final long RICE = 108;
    private static final long PAPRIKA_POWDER = 188;
    private static final long NOT_IN_CATALOG = 999_999;

    @LocalServerPort int port;

    private static List<String> names(ApiResponse pantry) {
        List<String> names = new ArrayList<>();
        for (JsonNode item : pantry.json()) {
            names.add(item.path("name").asString(""));
        }
        return names;
    }

    private static ApiResponse pantry(ApiClient client) {
        ApiResponse response = client.get("/api/pantry");
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        return response;
    }

    // US-01

    @Test
    void us01Ak1AddingACatalogIngredientPutsItIntoThePantry() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse added = client.put("/api/pantry/" + RICE, null);

        assertThat(added.status()).as(added.toString()).isEqualTo(200);
        assertThat(added.json().path("ingredientId").asLong()).isEqualTo(RICE);
        assertThat(added.json().path("name").asString("")).isEqualTo("Reis");
        ApiResponse list = pantry(client);
        assertThat(list.json()).hasSize(1);
        assertThat(list.json().get(0).path("ingredientId").asLong()).isEqualTo(RICE);
        assertThat(names(list)).containsExactly("Reis");
    }

    @Test
    void us01Ak2AddingTheSameIngredientTwiceKeepsOneItem() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + RICE, null);

        ApiResponse again = client.put("/api/pantry/" + RICE, null);

        assertThat(again.status()).as(again.toString()).isEqualTo(200);
        assertThat(again.json().path("ingredientId").asLong()).isEqualTo(RICE);
        assertThat(names(pantry(client))).containsExactly("Reis");
    }

    @Test
    void us01Ak3AddedIngredientSurvivesANewSessionWithoutSaving() {
        TestAccount account = TestAccount.register(port);
        account.client().put("/api/pantry/" + RICE, null);

        ApiClient restarted = account.loginOnNewDevice(port);

        assertThat(names(pantry(restarted))).containsExactly("Reis");
    }

    @Test
    void us01UnknownIngredientIsNotFoundAndNothingIsStored() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.put("/api/pantry/" + NOT_IN_CATALOG, null);

        assertThat(response.status()).as(response.toString()).isEqualTo(404);
        assertThat(response.errorCode()).isEqualTo("NOT_FOUND");
        assertThat(pantry(client).json()).isEmpty();
    }

    @Test
    void us01PutWithoutCsrfTokenIsForbidden() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.send("PUT", "/api/pantry/" + RICE, null, false);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(pantry(client).json()).isEmpty();
    }

    // US-02

    @Test
    void us02Ak1ShowsExactlyTheItemsSortedAlphabeticallyByName() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);
        client.put("/api/pantry/" + RICE, null);

        ApiResponse list = pantry(client);

        assertThat(names(list)).containsExactly("Reis", "Tomate");
    }

    @Test
    void us02Ak1SortsByNameNotByIdOrInsertionOrder() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);
        client.put("/api/pantry/" + PAPRIKA_POWDER, null);
        client.put("/api/pantry/" + RICE, null);

        assertThat(names(pantry(client))).containsExactly("Paprikapulver", "Reis", "Tomate");
    }

    @Test
    void us02Ak2EmptyPantryIsAnEmptyList() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse list = pantry(client);

        assertThat(list.json().isArray()).isTrue();
        assertThat(list.json()).isEmpty();
    }

    @Test
    void us02WithoutSessionIsUnauthenticated() {
        ApiResponse response = new ApiClient(port).get("/api/pantry");

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void us02PantryOfOneAccountIsInvisibleToAnother() {
        TwoAccounts accounts = TwoAccounts.register(port);
        accounts.owner().client().put("/api/pantry/" + RICE, null);

        accounts.assertOtherSeesNothing("/api/pantry", "Reis");
        assertThat(pantry(accounts.other().client()).json()).isEmpty();
    }

    // US-03

    @Test
    void us03Ak1RemovedIngredientIsGoneAndOtherItemsStay() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);
        client.put("/api/pantry/" + RICE, null);

        ApiResponse removed = client.delete("/api/pantry/" + TOMATO);

        assertThat(removed.status()).as(removed.toString()).isEqualTo(204);
        assertThat(names(pantry(client))).containsExactly("Reis");
    }

    @Test
    void us03Ak2RemovesImmediatelyWithoutAnyConfirmationStep() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);

        ApiResponse removed = client.delete("/api/pantry/" + TOMATO);

        assertThat(removed.status()).isEqualTo(204);
        assertThat(removed.body()).isNullOrEmpty();
        assertThat(pantry(client).json()).isEmpty();
    }

    @Test
    void us03RemovingAnAbsentIngredientIsStill204() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse removed = client.delete("/api/pantry/" + TOMATO);

        assertThat(removed.status()).as(removed.toString()).isEqualTo(204);
    }

    @Test
    void us03RemovingTwiceIsStill204() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);
        client.delete("/api/pantry/" + TOMATO);

        assertThat(client.delete("/api/pantry/" + TOMATO).status()).isEqualTo(204);
    }

    @Test
    void us03RemovingFromOneAccountNeverTouchesTheOther() {
        TwoAccounts accounts = TwoAccounts.register(port);
        accounts.owner().client().put("/api/pantry/" + TOMATO, null);
        accounts.other().client().put("/api/pantry/" + TOMATO, null);

        ApiResponse removed = accounts.other().client().delete("/api/pantry/" + TOMATO);

        assertThat(removed.status()).isEqualTo(204);
        assertThat(names(pantry(accounts.owner().client()))).containsExactly("Tomate");
        assertThat(pantry(accounts.other().client()).json()).isEmpty();
    }

    @Test
    void us03DeleteWithoutCsrfTokenIsForbiddenAndKeepsTheItem() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);

        ApiResponse response = client.send("DELETE", "/api/pantry/" + TOMATO, null, false);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(names(pantry(client))).containsExactly("Tomate");
    }

    // US-03 AK 3: used up

    private static JsonNode only(ApiClient client) {
        JsonNode list = pantry(client).json();
        assertThat(list).hasSize(1);
        return list.get(0);
    }

    @Test
    void us03Ak3UsedUpIngredientStaysListedAndIsMarked() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);

        ApiResponse usedUp = client.put("/api/pantry/" + TOMATO + "/used-up", null);

        assertThat(usedUp.status()).as(usedUp.toString()).isEqualTo(200);
        assertThat(usedUp.json().path("name").asString("")).isEqualTo("Tomate");
        assertThat(usedUp.json().path("usedUp").asBoolean(false)).isTrue();
        assertThat(only(client).path("usedUp").asBoolean(false)).isTrue();
    }

    @Test
    void us03Ak3APresentIngredientCarriesNoUsedUpField() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse added = client.put("/api/pantry/" + TOMATO, null);

        assertThat(added.json().has("usedUp")).isFalse();
        assertThat(only(client).has("usedUp")).isFalse();
    }

    @Test
    void us03Ak3AddingAUsedUpIngredientMakesItPresentAgain() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);
        client.put("/api/pantry/" + TOMATO + "/used-up", null);

        ApiResponse back = client.put("/api/pantry/" + TOMATO, null);

        assertThat(back.json().has("usedUp")).isFalse();
        assertThat(only(client).has("usedUp")).isFalse();
    }

    @Test
    void us03UsedUpIsIdempotentAndAlsoWorksForAnAbsentIngredient() {
        ApiClient client = TestAccount.register(port).client();

        client.put("/api/pantry/" + TOMATO + "/used-up", null);
        ApiResponse again = client.put("/api/pantry/" + TOMATO + "/used-up", null);

        assertThat(again.status()).isEqualTo(200);
        assertThat(only(client).path("usedUp").asBoolean(false)).isTrue();
    }

    @Test
    void us03AUsedUpIngredientCanBeRemovedForGood() {
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO + "/used-up", null);

        assertThat(client.delete("/api/pantry/" + TOMATO).status()).isEqualTo(204);
        assertThat(pantry(client).json()).isEmpty();
    }

    @Test
    void us03UsingUpInOneAccountNeverTouchesTheOther() {
        TwoAccounts accounts = TwoAccounts.register(port);
        accounts.owner().client().put("/api/pantry/" + TOMATO, null);
        accounts.other().client().put("/api/pantry/" + TOMATO, null);

        accounts.other().client().put("/api/pantry/" + TOMATO + "/used-up", null);

        assertThat(only(accounts.owner().client()).has("usedUp")).isFalse();
    }

    @Test
    void us03UsedUpOfAnUnknownIngredientIsNotFound() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response = client.put("/api/pantry/" + NOT_IN_CATALOG + "/used-up", null);

        assertThat(response.status()).isEqualTo(404);
        assertThat(pantry(client).json()).isEmpty();
    }

    @Test
    void us03UsedUpNeedsSessionAndCsrfToken() {
        String path = "/api/pantry/" + TOMATO + "/used-up";
        ApiClient client = TestAccount.register(port).client();
        client.put("/api/pantry/" + TOMATO, null);

        assertThat(new ApiClient(port).put(path, null).status()).isEqualTo(401);
        assertThat(client.send("PUT", path, null, false).status()).isEqualTo(403);
        assertThat(only(client).has("usedUp")).isFalse();
    }

    @Test
    void writingWithoutSessionIsUnauthenticated() {
        ApiClient anonymous = new ApiClient(port);

        ApiResponse put = anonymous.put("/api/pantry/" + RICE, null);
        ApiResponse delete = anonymous.delete("/api/pantry/" + RICE);

        assertThat(put.status()).as(put.toString()).isEqualTo(401);
        assertThat(delete.status()).as(delete.toString()).isEqualTo(401);
        assertThat(put.errorCode()).isEqualTo("UNAUTHENTICATED");
    }
}
