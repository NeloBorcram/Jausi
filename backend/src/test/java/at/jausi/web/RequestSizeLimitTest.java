package at.jausi.web;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Request bodies to /api/** are limited to 256 KB. A larger body answers 413 PAYLOAD_TOO_LARGE in
 * the contract's error format and changes nothing, with a Content-Length header ({@code chunked =
 * false}) and without one ({@code chunked = true}). The oversized bodies are otherwise valid
 * requests, padded with JSON whitespace, so only their size can be the reason for the rejection.
 */
@ApiTest
class RequestSizeLimitTest {
    private static final int LIMIT = 256 * 1024;
    private static final long RICE = 108;
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort int port;

    /**
     * The JSON object as UTF-8, padded with spaces before its closing brace to exactly {@code size}
     * bytes.
     */
    private static byte[] padded(Object body, int size) {
        byte[] json = JSON.writeValueAsString(body).getBytes(StandardCharsets.UTF_8);
        assertThat(json.length).isLessThanOrEqualTo(size);
        byte[] result = Arrays.copyOf(json, size);
        Arrays.fill(result, json.length - 1, size - 1, (byte) ' ');
        result[size - 1] = '}';
        return result;
    }

    private static Map<String, Object> recipe(String instructions) {
        return Map.of(
                "name",
                "Reis " + UUID.randomUUID(),
                "ingredients",
                List.of(Map.of("ingredientId", RICE)),
                "instructions",
                instructions);
    }

    private static void assertTooLarge(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(413);
        assertThat(response.headers().firstValue("content-type").orElse(""))
                .startsWith("application/json");
        assertThat(response.errorCode()).isEqualTo("PAYLOAD_TOO_LARGE");
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void createRecipeOneByteOverTheLimitIsRejected(boolean chunked) {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.sendBytes(
                        "POST", "/api/recipes", padded(recipe("Kochen."), LIMIT + 1), chunked);

        assertTooLarge(response);
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void createRecipeWithHugeFieldIsRejectedAsTooLargeBeforeValidation(boolean chunked) {
        ApiClient client = TestAccount.register(port).client();
        byte[] body =
                JSON.writeValueAsString(recipe("a".repeat(1024 * 1024)))
                        .getBytes(StandardCharsets.UTF_8);

        ApiResponse response = client.sendBytes("POST", "/api/recipes", body, chunked);

        assertTooLarge(response);
        assertThat(client.get("/api/recipes").json()).isEmpty();
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void editRecipeOverTheLimitIsRejectedAndKeepsTheRecipe(boolean chunked) {
        ApiClient client = TestAccount.register(port).client();
        ApiResponse created = client.post("/api/recipes", recipe("Kochen."));
        assertThat(created.status()).as(created.toString()).isEqualTo(201);
        String path = "/api/recipes/" + created.json().path("id").asLong();
        String before = client.get(path).body();

        ApiResponse response =
                client.sendBytes("PUT", path, padded(recipe("Neu."), LIMIT + 1), chunked);

        assertTooLarge(response);
        assertThat(client.get(path).body()).isEqualTo(before);
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void registrationOverTheLimitIsRejectedAndCreatesNoAccount(boolean chunked) {
        ApiClient client = new ApiClient(port);
        Map<String, String> credentials =
                credentials(TestAccount.uniqueEmail(), TestAccount.DEFAULT_PASSWORD);

        ApiResponse response =
                client.sendBytes("POST", "/api/account", padded(credentials, LIMIT + 1), chunked);

        assertTooLarge(response);
        assertThat(new ApiClient(port).post("/api/session", credentials).status()).isEqualTo(401);
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void loginOverTheLimitIsRejectedAndStartsNoSession(boolean chunked) {
        TestAccount account = TestAccount.register(port);
        ApiClient device = new ApiClient(port);

        ApiResponse response =
                device.sendBytes(
                        "POST",
                        "/api/session",
                        padded(credentials(account.email(), account.password()), LIMIT + 1),
                        chunked);

        assertTooLarge(response);
        assertThat(device.get("/api/session").status()).isEqualTo(401);
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void accountDeletionOverTheLimitIsRejectedAndKeepsTheAccount(boolean chunked) {
        TestAccount account = TestAccount.register(port);

        ApiResponse response =
                account.client()
                        .sendBytes(
                                "DELETE",
                                "/api/account",
                                padded(Map.of("password", account.password()), LIMIT + 1),
                                chunked);

        assertTooLarge(response);
        assertThat(account.client().get("/api/session").status()).isEqualTo(200);
    }

    /** The limit holds for every endpoint, also for one that does not read a body. */
    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void bodyOverTheLimitOnAnEndpointWithoutBodyIsRejected(boolean chunked) {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.sendBytes(
                        "PUT", "/api/pantry/" + RICE, padded(Map.of(), LIMIT + 1), chunked);

        assertTooLarge(response);
        assertThat(client.get("/api/pantry").json()).isEmpty();
    }

    @ParameterizedTest(name = "chunked = {0}")
    @ValueSource(booleans = {false, true})
    void bodyExactlyAtTheLimitIsAccepted(boolean chunked) {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse response =
                client.sendBytes("POST", "/api/recipes", padded(recipe("Kochen."), LIMIT), chunked);

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
        assertThat(client.get("/api/recipes").json()).hasSize(1);
    }

    /**
     * Every field of RecipeInput at its maxLength in api/openapi.yaml, with characters of three
     * bytes in UTF-8, sent as they are or as six-byte JSON escapes.
     */
    @ParameterizedTest(name = "escaped = {0}")
    @ValueSource(booleans = {false, true})
    void largestLegitimateRecipeIsAccepted(boolean escaped) {
        ApiClient client = TestAccount.register(port).client();
        ApiResponse catalog = client.get("/api/ingredients");
        assertThat(catalog.status()).as(catalog.toString()).isEqualTo(200);
        List<Map<String, Object>> lines = new ArrayList<>();
        for (JsonNode ingredient : catalog.json()) {
            if (lines.size() < 50) {
                lines.add(
                        Map.of(
                                "ingredientId",
                                ingredient.path("id").asLong(),
                                "quantity",
                                "€".repeat(50)));
            }
        }
        assertThat(lines).hasSize(50);
        String json =
                JSON.writeValueAsString(
                        Map.of(
                                "name",
                                "€".repeat(100),
                                "ingredients",
                                lines,
                                "instructions",
                                "€".repeat(10_000)));
        byte[] body =
                (escaped ? json.replace("€", "\\u20ac") : json).getBytes(StandardCharsets.UTF_8);
        assertThat(body.length).isBetween(30_000, LIMIT);

        ApiResponse response = client.sendBytes("POST", "/api/recipes", body, false);

        assertThat(response.status()).as(response.toString()).isEqualTo(201);
        assertThat(response.json().path("ingredients")).hasSize(50);
        assertThat(response.json().path("instructions").asString()).isEqualTo("€".repeat(10_000));
    }
}
