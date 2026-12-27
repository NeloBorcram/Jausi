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

/** Acceptance: past typed items remain discoverable across lists and devices, never across accounts. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingHistoryTest {
    private static final String LISTS = "/api/shopping-lists";
    private static final String HISTORY = "/api/shopping-history?search=";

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

    private static String create(ApiClient client) {
        return LISTS
                + "/"
                + success(client.post(LISTS, Map.of("name", "Weekly")), 201).path("id").asLong();
    }

    private static Map<String, Object> input(String name) {
        return Map.of("name", name, "category", "BAKERY");
    }

    private static void add(ApiClient client, String path, String name) {
        success(client.post(path + "/items", Map.of("items", List.of(input(name)))), 200);
    }

    @Test
    void frequentOldWordRanksFirstAndSurvivesDeletionAndDeviceChange() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        String path = create(client);
        add(client, path, "Toast Bread");
        add(client, path, "toast bread");
        add(client, path, "Tortilla");
        assertThat(client.delete(path).status()).isEqualTo(204);
        ApiResponse response = account.loginOnNewDevice(port).get(HISTORY + "T");
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store");
        JsonNode rows = success(response, 200);
        assertThat(rows.size()).isEqualTo(2);
        assertThat(rows.get(0).path("name").asString()).isEqualToIgnoringCase("Toast Bread");
        assertThat(rows.get(0).path("uses").asInt()).isEqualTo(2);
        assertThat(rows.get(0).path("category").asString()).isEqualTo("BAKERY");
        assertThat(rows.get(1).path("name").asString()).isEqualTo("Tortilla");
        assertThat(success(TestAccount.register(port).client().get(HISTORY + "T"), 200).size())
                .isZero();
        assertThat(new ApiClient(port).get(HISTORY + "T").status()).isEqualTo(401);
        assertThat(client.delete("/api/shopping-history").status()).isEqualTo(204);
        assertThat(success(client.get(HISTORY + "T"), 200).size()).isZero();
    }

    @Test
    void failedBatchDoesNotCreateHistoryAndCatalogNamesUseCurrentLanguage() {
        ApiClient client = TestAccount.register(port).client();
        String path = create(client);
        ApiResponse bad =
                client.post(
                        path + "/items",
                        Map.of(
                                "items",
                                List.of(
                                        input("Transient"),
                                        Map.of("name", "", "category", "BAKERY"))));
        assertThat(bad.status()).isEqualTo(400);
        assertThat(success(client.get(HISTORY + "Transient"), 200).size()).isZero();
        long flour =
                success(client.get("/api/ingredients?search=Mehl"), 200)
                        .get(0)
                        .path("id")
                        .asLong();
        success(
                client.post(
                        path + "/items",
                        Map.of("items", List.of(Map.of("ingredientId", flour, "category", "PANTRY")))),
                200);
        JsonNode row =
                success(client.header("Accept-Language", "en").get(HISTORY + "Fl"), 200).get(0);
        assertThat(row.path("ingredientId").asLong()).isEqualTo(flour);
        assertThat(row.path("name").asString()).isEqualTo("Flour");
    }
}
