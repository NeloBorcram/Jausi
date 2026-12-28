package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TwoAccounts;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import tools.jackson.databind.JsonNode;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Reusable shopping lists, explicit pantry receipts and configurable guest capability TTL. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingRetentionTest {
    private static final String LISTS = "/api/shopping-lists";
    private static final String HOME = "/api/household";
    private static final String PANTRY = HOME + "/pantry";
    private static final String PERSONAL = "/api/pantry";
    private static final long TOMATO = 1;
    private static final long RICE = 108;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void exposeShoppingAndHouseholds() {
        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 1"
                        + " where feature_key in ('shopping-list', 'shopping-guest', 'household')");
    }

    @AfterEach
    void restoreSeed() {
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 0, enabled_at = null"
                        + " where feature_key in ('shopping-list', 'shopping-guest', 'household')");
    }

    @Test
    void keptListsPersistAcrossShoppingRoundsAndOnlyReceivedItemsAreCleared() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient editor = accounts.other().client();
        String path = create(owner);
        JsonNode retained = retain(owner, path, true);
        assertThat(retained.path("keepActive").asBoolean()).isTrue();
        String code =
                success(owner.post(path + "/members/invitation", Map.of()), 200)
                        .path("code")
                        .asString();
        success(editor.post("/api/shopping-invitations/accept", Map.of("code", code)), 200);
        assertThat(editor.put(path + "/retention", Map.of("keepActive", false)).status())
                .isEqualTo(404);
        assertThat(success(owner.get(LISTS), 200).get(0).path("keepActive").asBoolean()).isTrue();

        long rice = add(owner, path, RICE);
        long tomato = add(owner, path, TOMATO);
        check(editor, path, rice);
        assertThat(editor.post(path + "/finish", Map.of()).status()).isEqualTo(404);
        JsonNode firstReceipt = success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(firstReceipt.path("archived").asBoolean()).isFalse();
        assertThat(firstReceipt.path("keepActive").asBoolean()).isTrue();
        assertThat(find(firstReceipt, rice).path("received").asBoolean()).isTrue();
        assertThat(find(firstReceipt, tomato).path("received").asBoolean()).isFalse();
        assertThat(ids(owner, PERSONAL)).containsExactly(RICE);

        check(editor, path, tomato);
        assertThat(editor.delete(path + "/received").status()).isEqualTo(404);
        JsonNode cleared = success(owner.delete(path + "/received"), 200);
        assertThat(cleared.path("items").size()).isEqualTo(1);
        assertThat(find(cleared, tomato).path("received").asBoolean()).isFalse();
        assertThat(find(cleared, tomato).path("checked").asBoolean()).isTrue();
        assertThat(ids(owner, PERSONAL)).containsExactly(RICE);
        JsonNode finished = success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(finished.path("archived").asBoolean()).isFalse();
        assertThat(find(finished, tomato).path("received").asBoolean()).isTrue();
        assertThat(ids(owner, PERSONAL)).containsExactlyInAnyOrder(TOMATO, RICE);
        assertThat(success(owner.delete(path + "/received"), 200).path("items").size()).isZero();

        // The same list and editing grant still work in a subsequent round.
        long next = add(editor, path, RICE);
        check(editor, path, next);
        JsonNode nextReceipt = success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(nextReceipt.path("archived").asBoolean()).isFalse();
        assertThat(success(editor.get(path), 200).path("keepActive").asBoolean()).isTrue();
        success(owner.put(path + "/retention", Map.of("keepActive", false)), 200);
        long finalItem = add(owner, path, TOMATO);
        check(owner, path, finalItem);
        JsonNode archived = success(owner.post(path + "/finish", Map.of()), 200);
        assertThat(archived.path("archived").asBoolean()).isTrue();
    }

    @Test
    void receiptDestinationIsExplicitAndAHouseholdMustBeAvailable() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient other = accounts.other().client();
        String path = create(owner);
        success(owner.put(path + "/retention", Map.of("keepActive", true)), 200);
        long rice = add(owner, path, RICE);
        check(owner, path, rice);
        assertThat(owner.post(path + "/finish", Map.of("pantry", "HOUSEHOLD")).status())
                .isEqualTo(404);
        assertThat(find(success(owner.get(path), 200), rice).path("received").asBoolean())
                .isFalse();
        assertThat(ids(owner, PERSONAL)).isEmpty();

        success(owner.post(HOME, Map.of("name", "Our kitchen")), 201);
        assertThat(owner.post(path + "/finish", Map.of("pantry", "HOUSEHOLD")).status())
                .isEqualTo(404);
        JsonNode invitation = success(owner.post(HOME + "/invitation", Map.of()), 200);
        String code = invitation.path("code").asString();
        success(other.post(HOME + "/accept", Map.of("code", code)), 200);
        assertThat(other.post(path + "/finish", Map.of("pantry", "HOUSEHOLD")).status())
                .isEqualTo(404);
        JsonNode received =
                success(owner.post(path + "/finish", Map.of("pantry", "HOUSEHOLD")), 200);
        assertThat(find(received, rice).path("received").asBoolean()).isTrue();
        assertThat(ids(owner, PANTRY)).containsExactly(RICE);
        assertThat(ids(other, PANTRY)).containsExactly(RICE);
        assertThat(ids(owner, PERSONAL)).isEmpty();
        assertThat(ids(other, PERSONAL)).isEmpty();

        // A later no-body retry cannot transfer a previously received item to personal pantry.
        success(owner.send("POST", path + "/finish", null, true), 200);
        assertThat(ids(owner, PERSONAL)).isEmpty();
        long tomato = add(owner, path, TOMATO);
        check(owner, path, tomato);
        success(owner.post(path + "/finish", Map.of("pantry", "PERSONAL")), 200);
        assertThat(ids(owner, PERSONAL)).containsExactly(TOMATO);
        assertThat(ids(other, PANTRY)).containsExactly(RICE);

        long secondTomato = add(owner, path, TOMATO);
        check(owner, path, secondTomato);
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 2"
                        + " where feature_key = 'household'");
        assertThat(owner.post(path + "/finish", Map.of("pantry", "HOUSEHOLD")).status())
                .isEqualTo(404);
        assertThat(find(success(owner.get(path), 200), secondTomato).path("received").asBoolean())
                .isFalse();
        // General shopping remains available even when the household grant is withdrawn.
        assertThat(retain(owner, path, true).path("keepActive").asBoolean()).isTrue();
        success(owner.post(path + "/finish", Map.of()), 200);
    }

    @Test
    void guestCapabilityDurationIsBoundedAndRotationStillInvalidatesOldLink() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient stranger = accounts.other().client();
        String path = create(owner);
        String endpoint = path + "/guest-link";
        JsonNode standard = success(owner.send("POST", endpoint, null, true), 201);
        assertExpiresIn(standard, 72);
        String old = standard.path("token").asString();
        assertThat(stranger.post(endpoint, Map.of("validForHours", 720)).status()).isEqualTo(404);
        assertThat(owner.post(endpoint, Map.of("validForHours", 0)).status()).isEqualTo(400);
        assertThat(owner.post(endpoint, Map.of("validForHours", 721)).status()).isEqualTo(400);
        assertThat(guest(old).get("/api/shared-shopping").status()).isEqualTo(200);

        JsonNode sevenDays = success(owner.post(endpoint, Map.of("validForHours", 168)), 201);
        assertExpiresIn(sevenDays, 168);
        String week = sevenDays.path("token").asString();
        assertThat(guest(old).get("/api/shared-shopping").status()).isEqualTo(404);
        JsonNode month = success(owner.post(endpoint, Map.of("validForHours", 720)), 201);
        assertExpiresIn(month, 720);
        String latest = month.path("token").asString();
        assertThat(guest(week).get("/api/shared-shopping").status()).isEqualTo(404);
        assertThat(guest(latest).get("/api/shared-shopping").status()).isEqualTo(200);
        assertThat(owner.delete(endpoint).status()).isEqualTo(204);
        assertThat(guest(latest).get("/api/shared-shopping").status()).isEqualTo(404);
    }

    private ApiClient guest(String secret) {
        return new ApiClient(port).header("X-Jausi-Guest-Token", secret);
    }

    private static void assertExpiresIn(JsonNode grant, long hours) {
        Instant expiry = Instant.parse(grant.path("expiresAt").asString());
        Instant now = Instant.now();
        assertThat(expiry)
                .isBetween(
                        now.plus(Duration.ofHours(hours)).minusSeconds(10),
                        now.plus(Duration.ofHours(hours)).plusSeconds(10));
    }

    private static String create(ApiClient owner) {
        return LISTS
                + "/"
                + success(owner.post(LISTS, Map.of("name", "Weekly shopping")), 201)
                        .path("id")
                        .asLong();
    }

    private static long add(ApiClient client, String path, long ingredient) {
        var input = Map.of("ingredientId", ingredient, "category", "PANTRY");
        JsonNode items =
                success(client.post(path + "/items", Map.of("items", List.of(input))), 200)
                        .path("items");
        for (JsonNode item : items) {
            if (item.path("ingredientId").asLong() == ingredient
                    && !item.path("received").asBoolean()) {
                return item.path("id").asLong();
            }
        }
        throw new AssertionError("Expected new item was absent");
    }

    private static JsonNode retain(ApiClient client, String path, boolean keepActive) {
        return success(client.put(path + "/retention", Map.of("keepActive", keepActive)), 200);
    }

    private static void check(ApiClient client, String path, long item) {
        success(client.send("PATCH", path + "/items/" + item, Map.of("checked", true), true), 200);
    }

    private static JsonNode find(JsonNode list, long itemId) {
        for (JsonNode item : list.path("items")) {
            if (item.path("id").asLong() == itemId) {
                return item;
            }
        }
        throw new AssertionError("Expected item was absent");
    }

    private static List<Long> ids(ApiClient client, String pantry) {
        List<Long> result = new ArrayList<>();
        for (JsonNode row : success(client.get(pantry), 200)) {
            result.add(row.path("ingredientId").asLong());
        }
        return result;
    }

    private static JsonNode success(ApiResponse response, int status) {
        assertThat(response.status()).as(response.toString()).isEqualTo(status);
        return response.json();
    }
}
