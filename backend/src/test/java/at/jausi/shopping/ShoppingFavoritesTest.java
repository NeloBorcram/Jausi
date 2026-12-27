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

/** Acceptance criteria: private cross-device templates, no stale stock, explicit star/unstar. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingFavoritesTest {
    private static final String LISTS = "/api/shopping-lists";
    private static final String FAVORITES = "/api/shopping-favorites";

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void enableFeature() {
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

    private static String add(ApiClient client, String path, Map<String, Object> input) {
        JsonNode rows =
                success(client.post(path + "/items", Map.of("items", List.of(input))), 200)
                        .path("items");
        return path + "/items/" + rows.get(rows.size() - 1).path("id").asLong();
    }

    private static JsonNode star(ApiClient client, String item) {
        return success(client.post(item + "/favorite", Map.of()), 200);
    }

    @Test
    void customFavoriteSurvivesListDeletionAndNewLoginAndCanBeRemoved() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        String path = create(client, "Weekly shop");
        String detergent =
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
        JsonNode favorite = star(client, detergent).get(0);
        assertThat(favorite.path("name").asString()).isEqualTo("Detergent");
        assertThat(favorite.path("category").asString()).isEqualTo("HOUSEHOLD");
        assertThat(favorite.path("quantityText").asString()).isEqualTo("one bottle");
        assertThat(star(client, detergent).size()).isEqualTo(1);
        String other =
                add(
                        client,
                        path,
                        Map.of(
                                "name",
                                "detergent",
                                "category",
                                "HOUSEHOLD",
                                "quantityText",
                                "two bottles"));
        assertThat(star(client, other).get(0).path("id").asLong())
                .isEqualTo(favorite.path("id").asLong());
        assertThat(client.delete(path).status()).isEqualTo(204);
        ApiClient device = account.loginOnNewDevice(port);
        ApiResponse response = device.get(FAVORITES);
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store");
        JsonNode favorites = success(response, 200);
        assertThat(favorites.size()).isEqualTo(1);
        assertThat(favorites.get(0).path("quantityText").asString()).isEqualTo("one bottle");
        assertThat(
                        success(device.delete(FAVORITES + "/" + favorite.path("id").asLong()), 200)
                                .size())
                .isZero();
        assertThat(success(client.get(FAVORITES), 200).size()).isZero();
    }

    @Test
    void catalogFavoriteKeepsDemandAndPackButNotStockOrPurchaseState() {
        ApiClient client = TestAccount.register(port).client();
        long flourId =
                success(client.get("/api/ingredients?search=Mehl"), 200).get(0).path("id").asLong();
        String path = create(client, "Weekend baking");
        String flour =
                add(
                        client,
                        path,
                        Map.of(
                                "ingredientId",
                                flourId,
                                "category",
                                "PANTRY",
                                "amount",
                                0.75,
                                "unit",
                                "KG",
                                "stockAmount",
                                0.2,
                                "packSize",
                                1));
        success(client.send("PATCH", flour, Map.of("checked", true), true), 200);
        JsonNode favorite = star(client, flour).get(0);
        assertThat(favorite.path("ingredientId").asLong()).isEqualTo(flourId);
        assertThat(favorite.path("amount").asDouble()).isEqualTo(750);
        assertThat(favorite.path("unit").asString()).isEqualTo("G");
        assertThat(favorite.path("packSize").asDouble()).isEqualTo(1000);
        assertThat(favorite.has("stockAmount")).isFalse();
        assertThat(favorite.has("checked")).isFalse();
        String second = create(client, "Another shop");
        add(
                client,
                second,
                Map.of(
                        "ingredientId",
                        favorite.path("ingredientId").asLong(),
                        "category",
                        favorite.path("category").asString(),
                        "amount",
                        favorite.path("amount").asDouble(),
                        "unit",
                        favorite.path("unit").asString(),
                        "packSize",
                        favorite.path("packSize").asDouble()));
        JsonNode row = success(client.get(second), 200).path("items").get(0);
        assertThat(row.path("stockAmount").isNull()).isTrue();
        assertThat(row.path("checked").asBoolean()).isFalse();
        assertThat(row.path("missingAmount").asDouble()).isEqualTo(750);
    }

    @Test
    void quotaAllowsAnExistingStarButRejectsANewOne() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        String path = create(client, "Weekly shop");
        String existing = add(client, path, Map.of("name", "Soap", "category", "HOUSEHOLD"));
        star(client, existing);
        Long actor =
                jdbc.queryForObject(
                        "select id from account where email = ?", Long.class, account.email());
        jdbc.update(
                "insert into shopping_favorite(account_id, identity_key, custom_name, category) "
                        + "select ?, 'custom:OTHER:sample ' || n, 'Sample ' || n, 'OTHER' "
                        + "from generate_series(1, 99) n",
                actor);
        assertThat(star(client, existing).size()).isEqualTo(100);
        String extra = add(client, path, Map.of("name", "Apple", "category", "PRODUCE"));
        assertThat(client.post(extra + "/favorite", Map.of()).status()).isEqualTo(409);
        assertThat(success(client.get(FAVORITES), 200).size()).isEqualTo(100);
    }

    @Test
    void foreignItemsAndFavoriteIdsAreNotAccessibleAndFeatureGrantIsRequired() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient stranger = accounts.other().client();
        String path = create(owner, "Private shop");
        String item = add(owner, path, Map.of("name", "Personal item", "category", "OTHER"));
        long favoriteId = star(owner, item).get(0).path("id").asLong();
        assertThat(success(stranger.get(FAVORITES), 200).size()).isZero();
        assertThat(stranger.post(item + "/favorite", Map.of()).status()).isEqualTo(404);
        assertThat(stranger.delete(FAVORITES + "/" + favoriteId).status()).isEqualTo(404);
        assertThat(success(owner.get(FAVORITES), 200).size()).isEqualTo(1);
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 1 where feature_key ="
                        + " 'shopping-list'");
        assertThat(owner.get(FAVORITES).status()).isEqualTo(404);
        assertThat(owner.post(item + "/favorite", Map.of()).status()).isEqualTo(404);
        assertThat(owner.delete(FAVORITES + "/" + favoriteId).status()).isEqualTo(404);
    }
}
