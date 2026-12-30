package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

@ApiTest
@TestPropertySource(
        properties = {
            "jausi.recipe-import.enabled=true",
            "jausi.recipe-integration.external-enabled=true",
            "jausi.recipe-integration.allow-all-users=true",
            "jausi.recipe-integration.oauth-enabled=true",
            "jausi.recipe-integration.oauth-refresh-enabled=true",
            "jausi.recipe-integration.oauth-issuer=https://oauth.example.invalid",
            "jausi.recipe-integration.oauth-client-id=test-client",
            "jausi.recipe-integration.oauth-redirect-uri=https://oauth.example.invalid/callback"
        })
class RecipeOAuthRefreshAcceptanceTest {
    private static final String ISSUER = "https://oauth.example.invalid";
    private static final String MCP = "/api/v1/external/mcp";
    private static final String RESOURCE = ISSUER + MCP;
    private static final String CLIENT = "test-client";
    private static final String CALLBACK = ISSUER + "/callback";
    private static final String CONSENT = "/api/v1/recipe-oauth/consent";
    private static final String SCOPES =
            "ingredients:read recipes:read recipes:write offline_access";
    private static final String CONNECTIONS = "/api/v1/recipe-oauth/connections";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final HttpClient HTTP =
            HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void discoveryAdvertisesOfflineAccessOnlyWhenEnabled() {
        var anonymous = new ApiClient(port);
        var authorization = anonymous.get("/.well-known/oauth-authorization-server");
        assertThat(authorization.status()).isEqualTo(200);
        assertThat(strings(authorization.json().path("grant_types_supported")))
                .containsExactlyInAnyOrder("authorization_code", "refresh_token");
        assertThat(strings(authorization.json().path("scopes_supported")))
                .contains("offline_access");
        assertThat(authorization.json().path("revocation_endpoint").asString())
                .isEqualTo(ISSUER + "/oauth/revoke");
        var metadata = anonymous.get("/.well-known/oauth-protected-resource" + MCP);
        assertThat(metadata.status()).isEqualTo(200);
        assertThat(strings(metadata.json().path("scopes_supported")))
                .contains("ingredients:read", "recipes:read", "recipes:write")
                .doesNotContain("offline_access");
    }

    @Test
    void offlineAccessIsExplicitAndCanNeverIncludeEditorialPermission() throws Exception {
        var browser = TestAccount.register(port).client();
        var online = Flow.create("recipes:read");
        var onlineToken = form("/oauth/token", tokenParameters(online, approve(browser, online)));
        assertThat(onlineToken.status()).isEqualTo(200);
        assertThat(onlineToken.json().path("refresh_token").isMissingNode()).isTrue();

        for (String invalid :
                List.of("offline_access", "recipes:read offline_access catalog:drafts:write")) {
            var response =
                    browser.get(
                            "/oauth/authorize?"
                                    + encoded(authorizeParameters(Flow.create(invalid))));
            assertThat(response.status()).isIn(400, 403, 404, 422);
            assertThat(response.headers().firstValue("Location")).isEmpty();
        }
        assertThat(browser.delete("/api/session").status()).isEqualTo(204);
        assertThat(toolList(bearer(onlineToken)).status()).isEqualTo(401);
    }

    @Test
    void refreshRotatesAcrossBrowserLogoutAndReplayInvalidatesEntireFamily() throws Exception {
        var account = TestAccount.register(port);
        var first = issue(account.client(), SCOPES);
        assertThat(account.client().delete("/api/session").status()).isEqualTo(204);
        assertThat(toolList(bearer(first)).status()).isEqualTo(200);
        var second = refresh(first);
        assertRotated(first, second, SCOPES);
        assertThat(toolList(bearer(first)).status()).isEqualTo(401);
        assertThat(toolList(bearer(second)).status()).isEqualTo(200);
        var third = refresh(second);
        assertRotated(second, third, SCOPES);
        assertThat(toolList(bearer(third)).status()).isEqualTo(200);

        // A replay of even a grandparent credential must invalidate current descendants.
        assertInvalidGrant(refresh(first));
        assertThat(toolList(bearer(third)).status()).isEqualTo(401);
        assertInvalidGrant(refresh(third));

        // The account still works; an independent fresh consent creates a new family.
        var newFamily = issue(account.loginOnNewDevice(port), "recipes:read offline_access");
        assertThat(toolList(bearer(newFamily)).status()).isEqualTo(200);
    }

    @Test
    void refreshedConnectionImportsAdaptiveRecipeAndReturnsCookingLink() throws Exception {
        var account = TestAccount.register(port);
        var first = issue(account.client(), SCOPES);
        assertThat(account.client().delete("/api/session").status()).isEqualTo(204);
        var second = refresh(first);
        assertRotated(first, second, SCOPES);
        var external = bearer(second);
        assertThat(toolList(external).json().toString())
                .contains("1.0", "1.1", "stepDetails", "variants");
        var preview =
                adaptiveTool(
                        external,
                        "validate_recipe",
                        Map.of("recipe", AdaptiveCookingRecipeApiTest.portable()));
        assertThat(preview.path("ready").asBoolean()).isTrue();
        assertThat(preview.path("variantMappings")).hasSize(2);
        var request = AdaptiveCookingRecipeApiTest.confirmation(preview.path("recipe"));
        var saved = adaptiveTool(external, "create_personal_recipe", request);
        AdaptiveCookingRecipeApiTest.assertAdaptive(saved);
        long id = saved.path("id").asLong();
        assertThat(id).isPositive();
        assertThat(saved.path("cookUrl").asString())
                .isEqualTo(ISSUER + "/recipes/" + id + "?cook=1");
        assertThat(adaptiveTool(external, "create_personal_recipe", request)).isEqualTo(saved);
        var exported = adaptiveTool(external, "get_recipe", Map.of("id", id));
        assertThat(exported.path("schemaVersion").asString()).isEqualTo("1.1");
        assertThat(exported.path("variants")).hasSize(2);
        var browser = account.loginOnNewDevice(port);
        AdaptiveCookingRecipeApiTest.assertAdaptive(browser.get("/api/recipes/" + id).json());
        assertThat(browser.delete("/api/recipes/" + id).status()).isEqualTo(204);
    }

    private static JsonNode adaptiveTool(ApiClient external, String name, Object arguments) {
        var response =
                external.post(
                        MCP,
                        Map.of(
                                "jsonrpc",
                                "2.0",
                                "id",
                                1,
                                "method",
                                "tools/call",
                                "params",
                                Map.of("name", name, "arguments", arguments)));
        assertThat(response.status()).isEqualTo(200);
        assertThat(response.json().path("result").path("isError").asBoolean()).isFalse();
        return response.json().path("result").path("structuredContent").path("data");
    }

    @Test
    void concurrentRefreshReuseNeverLeavesAnActiveDescendant() throws Exception {
        var first = issue(TestAccount.register(port).client(), "recipes:read offline_access");
        try (var concurrent = Executors.newFixedThreadPool(2)) {
            var a = concurrent.submit(() -> refresh(first));
            var b = concurrent.submit(() -> refresh(first));
            var responses = List.of(a.get(), b.get());
            assertThat(responses.stream().map(ApiResponse::status))
                    .containsExactlyInAnyOrder(200, 400);
            var winning =
                    responses.stream().filter(r -> r.status() == 200).findFirst().orElseThrow();
            var losing =
                    responses.stream().filter(r -> r.status() == 400).findFirst().orElseThrow();
            assertInvalidGrant(losing);
            assertThat(toolList(bearer(winning)).status()).isEqualTo(401);
            assertInvalidGrant(refresh(winning));
        }
    }

    @Test
    void clientResourceAndScopeBindingCannotBeBypassedOnRefresh() throws Exception {
        var first = issue(TestAccount.register(port).client(), "recipes:read offline_access");
        for (var change :
                List.of(
                        Map.entry("client_id", "unregistered"),
                        Map.entry("resource", ISSUER + "/different"),
                        Map.entry("resource", RESOURCE + "/"),
                        Map.entry(
                                "scope",
                                "ingredients:read recipes:read recipes:write catalog:drafts:write"
                                        + " offline_access"))) {
            var params = refreshParameters(first);
            params.put(change.getKey(), change.getValue());
            var invalid = form("/oauth/token", params);
            assertThat(invalid.status())
                    .as("invalid refresh parameter %s", change.getKey())
                    .isEqualTo(400);
            assertThat(invalid.json().path("access_token").isMissingNode()).isTrue();
            assertThat(invalid.json().path("refresh_token").isMissingNode()).isTrue();
            assertThat(toolList(bearer(first)).status()).isEqualTo(200);
        }
        for (String missing : List.of("client_id", "resource", "refresh_token")) {
            var params = refreshParameters(first);
            params.remove(missing);
            assertThat(form("/oauth/token", params).status()).isEqualTo(400);
        }
        var result = refresh(first);
        assertRotated(first, result, "recipes:read offline_access");
        var list = toolList(bearer(result));
        assertThat(list.status()).isEqualTo(200);
        assertThat(list.json().toString())
                .contains("search_recipes", "get_recipe")
                .doesNotContain(
                        "search_ingredients", "create_personal_recipe", "propose_catalog_recipe");
        assertThat(bearer(result).get("/api/v1/external/recipes").status()).isIn(401, 403);
        assertThat(bearer(result).get("/api/recipes").status()).isEqualTo(401);
    }

    @Test
    void explicitOAuthRevocationInvalidatesFamilyButNotOtherIndependentConsent() throws Exception {
        var browser = TestAccount.register(port).client();
        var token = issue(browser, SCOPES);
        var second = refresh(token);
        assertRotated(token, second, SCOPES);
        var unrelated = issue(browser, "recipes:read offline_access");
        var bad = revokeParameters(refreshToken(second));
        bad.put("resource", ISSUER + "/wrong");
        assertThat(form("/oauth/revoke", bad).status()).isEqualTo(400);
        bad = revokeParameters(refreshToken(second));
        bad.put("client_id", "unregistered");
        assertThat(form("/oauth/revoke", bad).status()).isEqualTo(400);
        assertThat(toolList(bearer(second)).status()).isEqualTo(200);

        var revoked = form("/oauth/revoke", revokeParameters(refreshToken(second)));
        assertThat(revoked.status()).isEqualTo(200);
        assertThat(revoked.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(toolList(bearer(second)).status()).isEqualTo(401);
        assertInvalidGrant(refresh(second));
        assertThat(toolList(bearer(unrelated)).status()).isEqualTo(200);
        // RFC 7009: unknown and previously revoked token must not reveal existence.
        assertThat(form("/oauth/revoke", revokeParameters(refreshToken(second))).status())
                .isEqualTo(200);
        assertThat(
                        form(
                                        "/oauth/revoke",
                                        revokeParameters(
                                                refreshToken(second)
                                                                .substring(
                                                                        0,
                                                                        refreshToken(second)
                                                                                        .length()
                                                                                - 43)
                                                        + verifier()))
                                .status())
                .isEqualTo(200);
    }

    @Test
    void browserConnectionManagementIsOwnerOnlyCsrfProtectedAndRevokesFamily() throws Exception {
        var owner = TestAccount.register(port);
        var browser = owner.client();
        var token = issue(browser, SCOPES);
        var second = refresh(token);
        assertRotated(token, second, SCOPES);
        var list = browser.get(CONNECTIONS);
        assertThat(list.status()).isEqualTo(200);
        assertThat(list.json()).hasSize(1);
        assertThat(list.json().toString())
                .doesNotContain(accessToken(second), refreshToken(second), refreshToken(token));
        var connection = list.json().get(0);
        String id = connection.path("id").asString();
        assertThat(UUID.fromString(id)).isNotNull();
        assertThat(strings(connection.path("scopes"))).contains("recipes:write", "recipes:read");
        var other = TestAccount.register(port).client();
        assertThat(other.get(CONNECTIONS).json()).isEmpty();
        assertThat(other.delete(CONNECTIONS + "/" + id).status()).isIn(403, 404);
        assertThat(browser.send("DELETE", CONNECTIONS + "/" + id, null, false).status())
                .isEqualTo(403);
        assertThat(bearer(second).get(CONNECTIONS).status()).isEqualTo(401);
        assertThat(toolList(bearer(second)).status()).isEqualTo(200);

        // Revocation also works after the issuing browser's session has ended.
        assertThat(browser.delete("/api/session").status()).isEqualTo(204);
        var newBrowser = owner.loginOnNewDevice(port);
        assertThat(newBrowser.delete(CONNECTIONS + "/" + id).status()).isEqualTo(204);
        assertThat(toolList(bearer(second)).status()).isEqualTo(401);
        assertInvalidGrant(refresh(second));
    }

    @Test
    void changedCredentialsAndDeletedAccountInvalidateOfflineUse() throws Exception {
        var changed = TestAccount.register(port);
        var token = issue(changed.client(), SCOPES);
        assertThat(changed.client().delete("/api/session").status()).isEqualTo(204);
        assertThat(toolList(bearer(token)).status()).isEqualTo(200);
        // Standalone password hash is the credential binding. Simulate an authoritative reset
        // using another registered account's independently salted hash; never expose raw hashes.
        var reset = TestAccount.register(port);
        assertThat(
                        jdbc.update(
                                "UPDATE account SET password_hash = (SELECT password_hash FROM"
                                        + " account WHERE email = ?) WHERE email = ?",
                                reset.email(),
                                changed.email()))
                .isEqualTo(1);
        assertThat(toolList(bearer(token)).status()).isEqualTo(401);
        assertInvalidGrant(refresh(token));

        var deleted = TestAccount.register(port);
        var deletedToken = issue(deleted.client(), SCOPES);
        assertThat(
                        deleted.client()
                                .delete("/api/account", Map.of("password", deleted.password()))
                                .status())
                .isEqualTo(204);
        assertThat(toolList(bearer(deletedToken)).status()).isEqualTo(401);
        assertInvalidGrant(refresh(deletedToken));
    }

    @Test
    void refreshCredentialsArePersistedAsHashesAndLifetimesAreBounded() throws Exception {
        var account = TestAccount.register(port);
        var first = issue(account.client(), SCOPES);
        UUID id = connectionId(account.client());
        String firstAccessHash = digest(accessToken(first));
        String firstRefreshHash = digest(refreshToken(first));
        assertThat(
                        jdbc.queryForObject(
                                "SELECT access_hash FROM recipe_oauth_connection WHERE id = ?",
                                String.class,
                                id))
                .isEqualTo(firstAccessHash);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM recipe_oauth_refresh_token WHERE"
                                        + " connection_id = ? AND token_hash = ? AND used_at IS NULL",
                                Long.class,
                                id,
                                firstRefreshHash))
                .isEqualTo(1);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT credential_binding FROM recipe_oauth_connection WHERE id ="
                                        + " ?",
                                String.class,
                                id))
                .matches("[a-f0-9]{64}");
        var createdAt = connectionTime(id, "created_at");
        var absolute = connectionTime(id, "expires_at");
        assertThat(Duration.between(createdAt, absolute)).isEqualTo(Duration.ofDays(30));
        assertThat(Duration.between(createdAt, connectionTime(id, "idle_expires_at")))
                .isEqualTo(Duration.ofDays(7));

        var next = refresh(first);
        assertRotated(first, next, SCOPES);
        assertThat(connectionId(account.client())).isEqualTo(id); // stable family ID
        assertThat(connectionTime(id, "expires_at")).isEqualTo(absolute);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT access_hash FROM recipe_oauth_connection WHERE id = ?",
                                String.class,
                                id))
                .isEqualTo(digest(accessToken(next)));
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM recipe_oauth_refresh_token WHERE"
                                        + " connection_id = ? AND token_hash = ? AND used_at IS NOT"
                                        + " NULL",
                                Long.class,
                                id,
                                firstRefreshHash))
                .isEqualTo(1);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM recipe_oauth_refresh_token WHERE"
                                        + " connection_id = ? AND token_hash = ? AND used_at IS NULL",
                                Long.class,
                                id,
                                digest(refreshToken(next))))
                .isEqualTo(1);
        assertInvalidGrant(refresh(first));
        assertThat(connectionTime(id, "revoked_at")).isNotNull();
    }

    @Test
    void eitherIdleOrAbsoluteExpirationInvalidatesOfflineCredentials() throws Exception {
        // Move only disposable test rows to the relevant expiration edge instead of sleeping.
        for (String expiryColumn : List.of("idle_expires_at", "expires_at")) {
            var browser = TestAccount.register(port).client();
            var token = issue(browser, SCOPES);
            UUID id = connectionId(browser);
            assertThat(toolList(bearer(token)).status()).isEqualTo(200);
            // The column name is selected only from the fixed constant list above.
            assertThat(
                            jdbc.update(
                                    "UPDATE recipe_oauth_connection SET "
                                            + expiryColumn
                                            + " = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE id"
                                            + " = ?",
                                    id))
                    .isEqualTo(1);
            assertThat(toolList(bearer(token)).status()).isEqualTo(401);
            assertInvalidGrant(refresh(token));
        }
    }

    @Test
    void changedIdentityBindingInvalidatesExistingStandaloneGrant() throws Exception {
        var account = TestAccount.register(port);
        var token = issue(account.client(), SCOPES);
        assertThat(account.client().delete("/api/session").status()).isEqualTo(204);
        // As with account migration, linking clears the local password hash.
        assertThat(
                        jdbc.update(
                                "UPDATE account SET password_hash = NULL, oidc_issuer = ?,"
                                        + " oidc_subject = ? WHERE email = ?",
                                ISSUER,
                                UUID.randomUUID().toString(),
                                account.email()))
                .isEqualTo(1);
        assertThat(toolList(bearer(token)).status()).isEqualTo(401);
        assertInvalidGrant(refresh(token));
    }

    private UUID connectionId(ApiClient browser) {
        var response = browser.get(CONNECTIONS);
        assertThat(response.status()).isEqualTo(200);
        assertThat(response.json()).hasSize(1);
        return UUID.fromString(response.json().get(0).path("id").asString());
    }

    private OffsetDateTime connectionTime(UUID id, String column) {
        return jdbc.queryForObject(
                "SELECT " + column + " FROM recipe_oauth_connection WHERE id = ?",
                OffsetDateTime.class,
                id);
    }

    private static String digest(String value) throws Exception {
        return HexFormat.of()
                .formatHex(
                        MessageDigest.getInstance("SHA-256")
                                .digest(value.getBytes(StandardCharsets.UTF_8)));
    }

    private ApiResponse issue(ApiClient browser, String scope) throws Exception {
        var flow = Flow.create(scope);
        var response = form("/oauth/token", tokenParameters(flow, approve(browser, flow)));
        assertIssued(response, scope);
        return response;
    }

    private ApiResponse refresh(ApiResponse previous) throws Exception {
        return form("/oauth/token", refreshParameters(previous));
    }

    private static Map<String, String> refreshParameters(ApiResponse previous) {
        return new LinkedHashMap<>(
                Map.of(
                        "grant_type",
                        "refresh_token",
                        "client_id",
                        CLIENT,
                        "resource",
                        RESOURCE,
                        "refresh_token",
                        refreshToken(previous)));
    }

    private static Map<String, String> revokeParameters(String token) {
        return new LinkedHashMap<>(
                Map.of(
                        "token", token,
                        "client_id", CLIENT,
                        "resource", RESOURCE));
    }

    private static String accessToken(ApiResponse response) {
        return response.json().path("access_token").asString();
    }

    private static String refreshToken(ApiResponse response) {
        return response.json().path("refresh_token").asString();
    }

    private static void assertIssued(ApiResponse response, String scope) {
        assertThat(response.status()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(response.json().path("token_type").asString()).isEqualTo("Bearer");
        assertThat(response.json().path("expires_in").asInt()).isEqualTo(900);
        assertThat(response.json().path("scope").asString().split(" "))
                .containsExactlyInAnyOrder(scope.split(" "));
        assertThat(accessToken(response)).startsWith("jo_");
        assertThat(refreshToken(response)).isNotBlank().isNotEqualTo(accessToken(response));
    }

    private static void assertRotated(ApiResponse previous, ApiResponse next, String scope) {
        assertIssued(next, scope);
        assertThat(accessToken(next)).isNotEqualTo(accessToken(previous));
        assertThat(refreshToken(next)).isNotEqualTo(refreshToken(previous));
    }

    private static void assertInvalidGrant(ApiResponse response) {
        assertThat(response.status()).isEqualTo(400);
        assertThat(response.json().path("error").asString()).isEqualTo("invalid_grant");
        assertThat(response.json().path("access_token").isMissingNode()).isTrue();
        assertThat(response.json().path("refresh_token").isMissingNode()).isTrue();
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
    }

    private static ApiResponse toolList(ApiClient external) {
        return external.post(MCP, Map.of("jsonrpc", "2.0", "id", 1, "method", "tools/list"));
    }

    private ApiClient bearer(ApiResponse issued) {
        return new ApiClient(port)
                .header("Accept-Language", "de")
                .header("Authorization", "Bearer " + issued.json().path("access_token").asString());
    }

    private String begin(ApiClient browser, Flow flow) {
        var start = browser.get("/oauth/authorize?" + encoded(authorizeParameters(flow)));
        assertThat(start.status()).isEqualTo(303);
        assertThat(URI.create(start.headers().firstValue("Location").orElseThrow()).getPath())
                .isEqualTo("/recipes/oauth-consent");
        var pending = browser.get(CONSENT);
        assertThat(pending.status()).isEqualTo(200);
        assertThat(pending.json().path("clientId").asString()).isEqualTo(CLIENT);
        assertThat(strings(pending.json().path("scopes")))
                .containsExactlyInAnyOrder(flow.scope().split(" "));
        var requestId = pending.json().path("requestId").asString();
        assertThat(requestId).isNotBlank();
        return requestId;
    }

    private String approve(ApiClient browser, Flow flow) {
        var id = begin(browser, flow);
        var approval = browser.post(CONSENT, Map.of("requestId", id, "approved", true));
        assertThat(approval.status()).isEqualTo(200);
        var redirect = redirect(approval, flow);
        assertThat(redirect).doesNotContainKey("error");
        var code = redirect.get("code");
        assertThat(code).isNotBlank();
        return code;
    }

    private static Map<String, String> redirect(ApiResponse decision, Flow flow) {
        var uri = URI.create(decision.json().path("redirectUri").asString());
        assertThat(uri.getScheme()).isEqualTo("https");
        assertThat(uri.getAuthority()).isEqualTo("oauth.example.invalid");
        assertThat(uri.getPath()).isEqualTo("/callback");
        assertThat(uri.getRawFragment()).isNull();
        Map<String, String> params = new LinkedHashMap<>();
        for (String p : uri.getRawQuery().split("&")) {
            var pair = p.split("=", 2);
            params.put(
                    URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
                    URLDecoder.decode(pair[1], StandardCharsets.UTF_8));
        }
        assertThat(params).containsEntry("state", flow.state()).containsEntry("iss", ISSUER);
        assertThat(params).doesNotContainKey("access_token");
        return params;
    }

    private static Map<String, String> authorizeParameters(Flow flow) {
        return new LinkedHashMap<>(
                Map.of(
                        "response_type",
                        "code",
                        "client_id",
                        CLIENT,
                        "redirect_uri",
                        CALLBACK,
                        "scope",
                        flow.scope(),
                        "state",
                        flow.state(),
                        "code_challenge",
                        flow.challenge(),
                        "code_challenge_method",
                        "S256",
                        "resource",
                        RESOURCE));
    }

    private static Map<String, String> tokenParameters(Flow flow, String code) {
        return new LinkedHashMap<>(
                Map.of(
                        "grant_type",
                        "authorization_code",
                        "client_id",
                        CLIENT,
                        "redirect_uri",
                        CALLBACK,
                        "code",
                        code,
                        "code_verifier",
                        flow.verifier(),
                        "resource",
                        RESOURCE));
    }

    private ApiResponse form(String path, Map<String, String> params) throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .header("Accept", "application/json")
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .POST(HttpRequest.BodyPublishers.ofString(encoded(params)))
                        .build();
        var response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
        return new ApiResponse(response.statusCode(), response.headers(), response.body());
    }

    private static String encoded(Map<String, String> params) {
        return params.entrySet().stream()
                .map(e ->
                        URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8)
                                + "="
                                + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
    }

    private static String[] strings(JsonNode array) {
        var result = new ArrayList<String>();
        for (JsonNode node : array) result.add(node.asString());
        return result.toArray(String[]::new);
    }

    private static String verifier() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    record Flow(String scope, String state, String verifier, String challenge) {
        static Flow create(String scope) throws Exception {
            String verifier = RecipeOAuthRefreshAcceptanceTest.verifier();
            String challenge =
                    Base64.getUrlEncoder()
                            .withoutPadding()
                            .encodeToString(
                                    MessageDigest.getInstance("SHA-256")
                                            .digest(verifier.getBytes(StandardCharsets.US_ASCII)));
            return new Flow(scope, UUID.randomUUID().toString(), verifier, challenge);
        }
    }
}
