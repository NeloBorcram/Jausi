package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import at.jausi.support.TwoAccounts;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

/**
 * Contract tests from the shopping journey acceptance criteria, independent of the implementation.
 */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingJourneyTest {
    private static final String LISTS = "/api/shopping-lists";
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void enableFeatureForThisFixture() {
        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 1 where feature_key ="
                        + " 'shopping-list'");
    }

    @AfterEach
    void restoreSeed() {
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 0, enabled_at = null"
                        + " where feature_key = 'shopping-list'");
    }

    private static JsonNode success(ApiResponse response, int status) {
        assertThat(response.status()).as(response.toString()).isEqualTo(status);
        return response.json();
    }

    private static String create(ApiClient client, String name) {
        return LISTS
                + "/"
                + success(client.post(LISTS, Map.of("name", name)), 201).path("id").asLong();
    }

    private static JsonNode add(ApiClient client, String path, Map<String, Object> item) {
        return success(client.post(path + "/items", Map.of("items", List.of(item))), 200)
                .path("items");
    }

    private static long flour(ApiClient client) {
        return success(client.get("/api/ingredients?search=Mehl"), 200).get(0).path("id").asLong();
    }

    @Test
    void finishReceivesOnlyCheckedCatalogItemsAndArchivesOnlyWhenDone() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        String path = create(owner, "Shopping receipt");
        long ingredient = flour(owner);
        JsonNode food =
                add(owner, path, Map.of("ingredientId", ingredient, "category", "PANTRY")).get(0);
        JsonNode other =
                add(owner, path, Map.of("name", "Detergent", "category", "HOUSEHOLD")).get(1);
        String foodPath = path + "/items/" + food.path("id").asLong();
        String otherPath = path + "/items/" + other.path("id").asLong();
        success(owner.send("PATCH", foodPath, Map.of("checked", true), true), 200);
        assertThat(accounts.other().client().post(path + "/finish", Map.of()).status())
                .isEqualTo(404);
        JsonNode partial = success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(partial.path("archived").asBoolean()).isFalse();
        assertThat(partial.path("items").get(0).path("received").asBoolean()).isTrue();
        assertThat(partial.path("items").get(1).path("received").asBoolean()).isFalse();
        JsonNode pantry = success(owner.get("/api/pantry"), 200);
        assertThat(pantry.size()).isEqualTo(1);
        assertThat(pantry.get(0).path("ingredientId").asLong()).isEqualTo(ingredient);
        success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(success(owner.get("/api/pantry"), 200).size()).isEqualTo(1);
        assertThat(owner.send("PATCH", foodPath, Map.of("checked", false), true).status())
                .isEqualTo(409);
        success(owner.send("PATCH", otherPath, Map.of("checked", true), true), 200);
        JsonNode complete = success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(complete.path("archived").asBoolean()).isTrue();
        var extra = Map.of("items", List.of(Map.of("name", "Extra", "category", "OTHER")));
        assertThat(owner.post(path + "/items", extra).status()).isEqualTo(409);
        assertThat(success(owner.get(LISTS), 200).get(0).path("archived").asBoolean()).isTrue();
    }

    @Test
    void twoRecipeDemandsUseOnePackAndSubtractStockOnlyOnce() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        String path = create(client, "Weekend cooking");
        long ingredient = flour(client);
        add(
                client,
                path,
                Map.of(
                        "ingredientId",
                        ingredient,
                        "category",
                        "PANTRY",
                        "amount",
                        250,
                        "unit",
                        "G",
                        "stockAmount",
                        200,
                        "packSize",
                        1000));
        JsonNode rows =
                add(
                        client,
                        path,
                        Map.of(
                                "ingredientId",
                                ingredient,
                                "category",
                                "PANTRY",
                                "amount",
                                0.5,
                                "unit",
                                "KG"));
        assertThat(rows.size()).isEqualTo(1);
        JsonNode row = rows.get(0);
        assertThat(row.path("amount").asDouble()).isEqualTo(750);
        assertThat(row.path("unit").asString()).isEqualTo("G");
        assertThat(row.path("stockAmount").asDouble()).isEqualTo(200);
        assertThat(row.path("missingAmount").asDouble()).isEqualTo(550);
        assertThat(row.path("packages").asInt()).isEqualTo(1);
        // Independent browser, not local-storage replay.
        JsonNode reopened = success(account.loginOnNewDevice(port).get(path), 200).path("items");
        assertThat(reopened.get(0).path("missingAmount").asDouble()).isEqualTo(550);
    }

    @Test
    void nonFoodAndUnknownQuantitiesArePreservedAndCheckedItemsCanBeReopened() {
        ApiClient client = TestAccount.register(port).client();
        String path = create(client, "Weekly shopping");
        JsonNode rows =
                add(
                        client,
                        path,
                        Map.of(
                                "name",
                                "Detergent",
                                "category",
                                "HOUSEHOLD",
                                "quantityText",
                                "one bottle"));
        JsonNode row = rows.get(0);
        assertThat(row.path("quantityText").asString()).isEqualTo("one bottle");
        assertThat(row.path("category").asString()).isEqualTo("HOUSEHOLD");
        String item = path + "/items/" + row.path("id").asLong();
        JsonNode checked =
                success(client.send("PATCH", item, Map.of("checked", true), true), 200)
                        .path("items")
                        .get(0);
        assertThat(checked.path("checked").asBoolean()).isTrue();
        JsonNode unchecked =
                success(client.send("PATCH", item, Map.of("checked", false), true), 200)
                        .path("items")
                        .get(0);
        assertThat(unchecked.path("checked").asBoolean()).isFalse();
    }

    @Test
    void anotherAccountCannotReadAppendRenameCheckOrDeleteTheList() {
        TwoAccounts accounts = TwoAccounts.register(port);
        String path = create(accounts.owner().client(), "Private list");
        JsonNode row =
                add(
                                accounts.owner().client(),
                                path,
                                Map.of("name", "Personal item", "category", "OTHER"))
                        .get(0);
        String item = path + "/items/" + row.path("id").asLong();
        ApiClient stranger = accounts.other().client();
        accounts.assertOtherGetsNotFound(path);
        accounts.assertOtherSeesNothing(LISTS, "Private list", "Personal item");
        assertThat(
                        stranger.post(
                                        path + "/items",
                                        Map.of(
                                                "items",
                                                List.of(
                                                        Map.of(
                                                                "name",
                                                                "Injected",
                                                                "category",
                                                                "OTHER"))))
                                .status())
                .isEqualTo(404);
        assertThat(stranger.put(path, Map.of("name", "Hijacked")).status()).isEqualTo(404);
        assertThat(stranger.send("PATCH", item, Map.of("checked", true), true).status())
                .isEqualTo(404);
        assertThat(stranger.delete(item).status()).isEqualTo(404);
        assertThat(stranger.delete(path).status()).isEqualTo(404);
        assertThat(
                        success(accounts.owner().client().get(path), 200)
                                .path("items")
                                .get(0)
                                .path("checked")
                                .asBoolean())
                .isFalse();
    }

    @Test
    void shoppingRemainsOffWhenTheBetaIsNotAssignedToTheUser() {
        ApiClient client = TestAccount.register(port).client();
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 0 where feature_key ="
                        + " 'shopping-list'");
        assertThat(client.get(LISTS).status()).isEqualTo(404);
        assertThat(client.post(LISTS, Map.of("name", "Hidden")).status()).isEqualTo(404);
    }
}
