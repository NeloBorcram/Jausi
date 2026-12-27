package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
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

/** Acceptance criteria: only a live capability may read/check one list, not account data. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingGuestJourneyTest {
    private static final String LISTS = "/api/shopping-lists";
    private static final String GUEST = "/api/shared-shopping";
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void exposeShoppingAndGuestBeta() {
        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 1"
                        + " where feature_key in ('shopping-list', 'shopping-guest')");
    }

    @AfterEach
    void restoreSeed() {
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 0, enabled_at = null"
                        + " where feature_key in ('shopping-list', 'shopping-guest')");
    }

    @Test
    void guestCanReadCheckAndReopenButNeverEditOrReadPrivateData() {
        ApiClient owner = TestAccount.register(port).client();
        String path = createList(owner);
        long item = addItem(owner, path, "Flour", 750, 200);
        addItem(owner, path, "Hidden stock", 80, 80);
        ApiResponse issued = owner.send("POST", path + "/guest-link", null, true);
        String secret = success(issued, 201).path("token").asString();
        assertThat(secret).matches("[A-Za-z0-9_-]{43}");
        assertThat(issued.headers().firstValue("cache-control"))
                .hasValueSatisfying(header -> assertThat(header).contains("no-store"));
        assertThat(
                        jdbc.queryForObject(
                                "select guest_token_hash from shopping_list where id = ?",
                                String.class,
                                Long.parseLong(path.substring(path.lastIndexOf('/') + 1))))
                .isNotEqualTo(secret)
                .matches("[a-f0-9]{64}");
        assertThat(owner.get(path + "/guest-link").body()).doesNotContain(secret);

        ApiClient guest = guest(secret);
        ApiResponse read = guest.get(GUEST);
        JsonNode list = success(read, 200);
        assertThat(read.headers().firstValue("cache-control"))
                .hasValueSatisfying(header -> assertThat(header).contains("no-store"));
        assertThat(read.headers().allValues("set-cookie")).isEmpty();
        assertThat(read.body())
                .doesNotContain(
                        "Private name",
                        "Hidden stock",
                        "stockAmount",
                        "amount\"",
                        "accountId",
                        "ingredientId");
        assertThat(list.path("items").size()).isEqualTo(1);
        JsonNode row = list.path("items").get(0);
        assertThat(row.path("missingAmount").asInt()).isEqualTo(550);
        assertThat(row.path("packages").asInt()).isEqualTo(1);
        assertThat(row.path("name").asString()).isEqualTo("Flour");
        String target = GUEST + "/items/" + item;
        assertThat(
                        success(guest.send("PATCH", target, Map.of("checked", true), false), 200)
                                .path("items")
                                .get(0)
                                .path("checked")
                                .asBoolean())
                .isTrue();
        assertThat(success(owner.get(path), 200).path("items").get(0).path("checked").asBoolean())
                .isTrue();
        assertThat(
                        success(guest.send("PATCH", target, Map.of("checked", false), false), 200)
                                .path("items")
                                .get(0)
                                .path("checked")
                                .asBoolean())
                .isFalse();
        assertThat(
                        guest.send("PATCH", target, Map.of("checked", true, "amount", 1), false)
                                .status())
                .isEqualTo(400);
        assertThat(guest.send("PUT", target, Map.of("checked", true), false).status())
                .isIn(401, 403, 405);
        assertThat(guest.get(path).status()).isEqualTo(401);
        assertThat(guest.get("/api/pantry").status()).isEqualTo(401);
        assertThat(guest.get("/api/session").status()).isEqualTo(401);
    }

    @Test
    void unknownCrossListRotatedExpiredAndRevokedCapabilitiesFailClosed() {
        TestAccount ownerAccount = TestAccount.register(port);
        ApiClient owner = ownerAccount.client();
        ApiClient other = TestAccount.register(port).client();
        String path = createList(owner);
        String otherPath = createList(other);
        long otherItem = addItem(other, otherPath, "Other item", 1, 0);
        assertThat(other.get(path + "/guest-link").status()).isEqualTo(404);
        assertThat(other.send("POST", path + "/guest-link", null, true).status()).isEqualTo(404);
        assertThat(other.delete(path + "/guest-link").status()).isEqualTo(404);
        assertThat(owner.send("POST", path + "/guest-link", null, false).status()).isEqualTo(403);
        String token = issue(owner, path);
        ApiClient guest = guest(token);
        assertThat(
                        guest.send(
                                        "PATCH",
                                        GUEST + "/items/" + otherItem,
                                        Map.of("checked", true),
                                        false)
                                .status())
                .isEqualTo(404);
        assertThat(new ApiClient(port).get(GUEST).status()).isEqualTo(404);
        assertThat(guest("a".repeat(43)).get(GUEST).status()).isEqualTo(404);

        String replacement = issue(owner, path);
        assertThat(replacement).isNotEqualTo(token);
        assertThat(guest.get(GUEST).status()).isEqualTo(404);
        assertThat(guest(replacement).get(GUEST).status()).isEqualTo(200);
        jdbc.update(
                "update shopping_list set guest_expires_at = now() - interval '1 minute'"
                        + " where id = ?",
                Long.parseLong(path.substring(path.lastIndexOf('/') + 1)));
        assertThat(guest(replacement).get(GUEST).status()).isEqualTo(404);
        assertThat(success(owner.get(path + "/guest-link"), 200).path("expiresAt").isNull())
                .isTrue();

        String revoked = issue(owner, path);
        assertThat(owner.delete(path + "/guest-link").status()).isEqualTo(204);
        assertThat(guest(revoked).get(GUEST).status()).isEqualTo(404);

        String disabled = issue(owner, path);
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 2"
                        + " where feature_key = 'shopping-guest'");
        assertThat(guest(disabled).get(GUEST).status()).isEqualTo(404);
        assertThat(owner.send("POST", path + "/guest-link", null, true).status()).isEqualTo(404);
        // Revocation remains possible if the sharing grant was withdrawn.
        assertThat(owner.delete(path + "/guest-link").status()).isEqualTo(204);
        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 3"
                        + " where feature_key = 'shopping-guest'");
        String deleted = issue(owner, path);
        assertThat(owner.delete(path).status()).isEqualTo(204);
        assertThat(guest(deleted).get(GUEST).status()).isEqualTo(404);
    }

    private ApiClient guest(String secret) {
        return new ApiClient(port).header("X-Jausi-Guest-Token", secret);
    }

    private static JsonNode success(ApiResponse response, int status) {
        assertThat(response.status()).isEqualTo(status);
        return response.json();
    }

    private static String createList(ApiClient client) {
        return LISTS
                + "/"
                + success(client.post(LISTS, Map.of("name", "Private name")), 201)
                        .path("id")
                        .asLong();
    }

    private static long addItem(ApiClient client, String path, String name, int amount, int stock) {
        JsonNode rows =
                success(
                                client.post(
                                        path + "/items",
                                        Map.of(
                                                "items",
                                                List.of(
                                                        Map.of(
                                                                "name",
                                                                name,
                                                                "category",
                                                                "PANTRY",
                                                                "amount",
                                                                amount,
                                                                "unit",
                                                                "G",
                                                                "stockAmount",
                                                                stock,
                                                                "packSize",
                                                                1000)))),
                                200)
                        .path("items");
        return rows.get(rows.size() - 1).path("id").asLong();
    }

    private static String issue(ApiClient client, String path) {
        return success(client.send("POST", path + "/guest-link", null, true), 201)
                .path("token")
                .asString();
    }
}
