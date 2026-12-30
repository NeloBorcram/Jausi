package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import tools.jackson.databind.JsonNode;

import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

@ApiTest
@TestPropertySource(
        properties = {
            "jausi.recipe-import.enabled=true",
            "jausi.recipe-integration.external-enabled=true",
            "jausi.recipe-integration.allow-all-users=true",
            "jausi.recipe-integration.oauth-enabled=true",
            "jausi.recipe-integration.oauth-issuer=https://oauth.example.invalid",
            "jausi.recipe-integration.oauth-client-id=test-client",
            "jausi.recipe-integration.oauth-redirect-uri=https://oauth.example.invalid/callback"
        })
class RecipeOAuthAcceptanceTest {
    private static final String ISSUER = "https://oauth.example.invalid";
    private static final String MCP = "/api/v1/external/mcp";
    private static final String RESOURCE = ISSUER + MCP;
    private static final String CLIENT = "test-client";
    private static final String CALLBACK = ISSUER + "/callback";
    private static final String CONSENT = "/api/v1/recipe-oauth/consent";
    private static final String SCOPES = "ingredients:read recipes:read recipes:write";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final HttpClient HTTP =
            HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void discoveryAndChallengeDescribeTheConfiguredResource() {
        var anonymous =
                new ApiClient(port)
                        .header("X-Forwarded-Host", "untrusted.invalid")
                        .header("X-Forwarded-Proto", "http");
        var metadata = anonymous.get("/.well-known/oauth-protected-resource" + MCP);
        assertThat(metadata.status()).isEqualTo(200);
        assertThat(metadata.json().path("resource").asString()).isEqualTo(RESOURCE);
        assertThat(strings(metadata.json().path("authorization_servers"))).containsExactly(ISSUER);

        var authorization = anonymous.get("/.well-known/oauth-authorization-server");
        assertThat(authorization.status()).isEqualTo(200);
        assertThat(authorization.json().path("issuer").asString()).isEqualTo(ISSUER);
        assertThat(authorization.json().path("authorization_endpoint").asString())
                .isEqualTo(ISSUER + "/oauth/authorize");
        assertThat(authorization.json().path("token_endpoint").asString())
                .isEqualTo(ISSUER + "/oauth/token");
        assertThat(strings(authorization.json().path("response_types_supported")))
                .containsExactly("code");
        assertThat(strings(authorization.json().path("code_challenge_methods_supported")))
                .containsExactly("S256");
        assertThat(strings(authorization.json().path("grant_types_supported")))
                .containsExactly("authorization_code");
        assertThat(strings(authorization.json().path("token_endpoint_auth_methods_supported")))
                .contains("none");
        assertThat(authorization.json().toString())
                .doesNotContain("untrusted.invalid", "refresh_token");

        var denied = anonymous.get(MCP);
        assertThat(denied.status()).isEqualTo(401);
        assertThat(denied.headers().firstValue("WWW-Authenticate").orElse(""))
                .contains(
                        "Bearer",
                        "resource_metadata",
                        ISSUER + "/.well-known/oauth-protected-resource" + MCP);
        assertThat(denied.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
    }

    @Test
    void noCodeBeforeConsentAndDenialReturnsStateWithoutGrant() throws Exception {
        var browser = TestAccount.register(port).client();
        var flow = Flow.create(SCOPES);
        var pending = begin(browser, flow);
        assertThat(browser.get("/api/v1/integration-tokens").json()).isEmpty();
        assertThat(
                        browser.send(
                                        "POST",
                                        CONSENT,
                                        Map.of("requestId", pending, "approved", true),
                                        false)
                                .status())
                .isEqualTo(403);
        assertThat(browser.get("/api/v1/integration-tokens").json()).isEmpty();

        var other = TestAccount.register(port).client();
        assertThat(other.post(CONSENT, Map.of("requestId", pending, "approved", true)).status())
                .isIn(400, 403, 404);
        var rejected = browser.post(CONSENT, Map.of("requestId", pending, "approved", false));
        assertThat(rejected.status()).isEqualTo(200);
        var result = redirect(rejected, flow);
        assertThat(result).containsEntry("error", "access_denied").doesNotContainKey("code");
        assertThat(browser.get("/api/v1/integration-tokens").json()).isEmpty();
        assertThat(browser.post(CONSENT, Map.of("requestId", pending, "approved", true)).status())
                .isIn(400, 403, 404, 409);
    }

    @Test
    void authorizationRejectsWrongClientRedirectResourceScopeAndPkce() throws Exception {
        var browser = TestAccount.register(port).client();
        var flow = Flow.create(SCOPES);
        for (var change :
                List.of(
                        Map.entry("client_id", "unregistered"),
                        Map.entry(
                                "redirect_uri",
                                "https://oauth.example.invalid.evil.invalid/callback"),
                        Map.entry("redirect_uri", CALLBACK + "/other"),
                        Map.entry("resource", ISSUER + "/api/recipes"),
                        Map.entry("scope", "recipes:write catalog:publish"),
                        Map.entry("scope", "catalog:drafts:write"),
                        Map.entry("response_type", "token"),
                        Map.entry("code_challenge_method", "plain"),
                        Map.entry("code_challenge", "short"))) {
            var params = authorizeParameters(flow);
            params.put(change.getKey(), change.getValue());
            var invalid = browser.get("/oauth/authorize?" + encoded(params));
            assertThat(invalid.status())
                    .as("invalid authorization parameter: %s", change.getKey())
                    .isIn(400, 403, 404, 422);
            assertThat(invalid.headers().firstValue("Location")).isEmpty();
        }
        assertThat(browser.get("/api/v1/integration-tokens").json()).isEmpty();
    }

    @Test
    void tokenExchangeChecksPkceClientRedirectResourceAndNeverGrantsMoreScopes() throws Exception {
        var browser = TestAccount.register(port).client();
        for (var change :
                List.of(
                        Map.entry("code_verifier", verifier()),
                        Map.entry("client_id", "unregistered"),
                        Map.entry("redirect_uri", CALLBACK + "/wrong"),
                        Map.entry("resource", ISSUER + "/api/recipes"),
                        Map.entry("grant_type", "refresh_token"))) {
            var flow = Flow.create("recipes:read");
            var params = tokenParameters(flow, approve(browser, flow));
            params.put(change.getKey(), change.getValue());
            var denied = form("/oauth/token", params);
            assertThat(denied.status())
                    .as("invalid token parameter: %s", change.getKey())
                    .isEqualTo(400);
            assertThat(denied.json().path("access_token").isMissingNode()).isTrue();
            assertThat(denied.headers().firstValue("Cache-Control").orElse(""))
                    .contains("no-store");
        }

        var flow = Flow.create("recipes:read");
        var params = tokenParameters(flow, approve(browser, flow));
        params.put("scope", "recipes:read catalog:drafts:write recipes:write");
        var response = form("/oauth/token", params);
        if (response.status() == 200) {
            assertThat(response.json().path("scope").asString()).isEqualTo("recipes:read");
            var restricted = bearer(response);
            var tools =
                    restricted.post(MCP, Map.of("jsonrpc", "2.0", "id", 1, "method", "tools/list"));
            assertThat(tools.status()).isEqualTo(200);
            assertThat(tools.json().toString())
                    .contains("get_recipe", "search_recipes")
                    .doesNotContain("create_personal_recipe", "propose_catalog_recipe");
        } else {
            assertThat(response.status()).isEqualTo(400);
            assertThat(response.json().path("access_token").isMissingNode()).isTrue();
        }
    }

    @Test
    void codeIsSingleUseEvenUnderConcurrentExchange() throws Exception {
        var browser = TestAccount.register(port).client();
        var flow = Flow.create("recipes:read");
        var params = tokenParameters(flow, approve(browser, flow));
        try (var concurrent = Executors.newFixedThreadPool(2)) {
            var first = concurrent.submit(() -> form("/oauth/token", params));
            var second = concurrent.submit(() -> form("/oauth/token", params));
            assertThat(List.of(first.get().status(), second.get().status()))
                    .containsExactlyInAnyOrder(200, 400);
        }
        assertThat(form("/oauth/token", params).status()).isEqualTo(400);
    }

    @Test
    void oauthVeganRecipeFlowIsPrivateAndStopsOnLogout() throws Exception {
        var browser = TestAccount.register(port).client();
        var flow = Flow.create(SCOPES);
        var code = approve(browser, flow);
        var params = tokenParameters(flow, code);
        var issued = form("/oauth/token", params);
        assertThat(issued.status()).isEqualTo(200);
        assertThat(issued.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(issued.json().path("token_type").asString()).isEqualTo("Bearer");
        assertThat(issued.json().path("expires_in").asInt()).isEqualTo(900);
        assertThat(issued.json().path("access_token").asString()).startsWith("jo_");
        assertThat(issued.json().path("scope").asString().split(" "))
                .containsExactlyInAnyOrder(SCOPES.split(" "));
        assertThat(issued.json().path("refresh_token").isMissingNode()).isTrue();
        assertThat(form("/oauth/token", params).status()).isEqualTo(400);
        var external = bearer(issued);
        assertThat(external.get("/api/v1/external/recipes").status()).isIn(401, 403);
        VeganRecipeOAuthAcceptance.run(port, browser, external, jdbc);
        assertThat(browser.delete("/api/session").status()).isEqualTo(204);
        assertThat(
                        external.post(
                                        MCP,
                                        Map.of("jsonrpc", "2.0", "id", 99, "method", "tools/list"))
                                .status())
                .isEqualTo(401);
    }

    @Test
    void signedOutAuthorizationResumesOnlyInTheRotatedLoginSession() throws Exception {
        var account = TestAccount.register(port);
        var browser = new ApiClient(port);
        var flow = Flow.create("recipes:read");
        var start = browser.get("/oauth/authorize?" + encoded(authorizeParameters(flow)));
        assertThat(start.status()).isEqualTo(303);
        var login = URI.create(start.headers().firstValue("Location").orElseThrow());
        assertThat(login.getHost()).isNull();
        assertThat(login.getPath()).isEqualTo("/login");
        assertThat(browser.get(CONSENT).status()).isEqualTo(401);
        var priorSession = sessionCookies(browser);
        assertThat(priorSession).isNotEmpty();
        var loginResult =
                browser.post(
                        "/api/session",
                        TestAccount.credentials(account.email(), account.password()));
        assertThat(loginResult.status()).isEqualTo(200);
        // No fixation: the legacy login rotates the session cookie, but preserves only the
        // short-lived server-side OAuth request that the user started in this browser.
        assertThat(sessionCookies(browser)).isNotEmpty().isNotEqualTo(priorSession);
        var pending = browser.get(CONSENT);
        assertThat(pending.status()).isEqualTo(200);
        assertThat(pending.json().path("clientId").asString()).isEqualTo(CLIENT);
        assertThat(strings(pending.json().path("scopes"))).containsExactly("recipes:read");
        var id = pending.json().path("requestId").asString();
        var separate = account.loginOnNewDevice(port);
        assertThat(separate.post(CONSENT, Map.of("requestId", id, "approved", true)).status())
                .isIn(400, 403, 404);
        var approved = browser.post(CONSENT, Map.of("requestId", id, "approved", true));
        assertThat(approved.status()).isEqualTo(200);
        var code = redirect(approved, flow).get("code");
        assertThat(code).isNotBlank();
        assertThat(form("/oauth/token", tokenParameters(flow, code)).status()).isEqualTo(200);
    }

    @Test
    void oauthGrantCanBeRevokedFromTheExistingAccountUi() throws Exception {
        var browser = TestAccount.register(port).client();
        var flow = Flow.create("recipes:read");
        var issued = form("/oauth/token", tokenParameters(flow, approve(browser, flow)));
        assertThat(issued.status()).isEqualTo(200);
        var external = bearer(issued);
        assertThat(
                        external.post(
                                        MCP,
                                        Map.of("jsonrpc", "2.0", "id", 1, "method", "tools/list"))
                                .status())
                .isEqualTo(200);
        var list = browser.get("/api/v1/integration-tokens");
        assertThat(list.status()).isEqualTo(200);
        assertThat(list.json()).hasSize(1);
        assertThat(list.json().toString())
                .doesNotContain(issued.json().path("access_token").asString());
        var id = list.json().get(0).path("id").asString();
        assertThat(browser.delete("/api/v1/integration-tokens/" + id).status()).isEqualTo(204);
        assertThat(
                        external.post(
                                        MCP,
                                        Map.of("jsonrpc", "2.0", "id", 2, "method", "tools/list"))
                                .status())
                .isEqualTo(401);
    }

    @Test
    void logoutBetweenConsentAndExchangeInvalidatesCode() throws Exception {
        var browser = TestAccount.register(port).client();
        var flow = Flow.create("recipes:read");
        var code = approve(browser, flow);
        assertThat(browser.delete("/api/session").status()).isEqualTo(204);
        var denied = form("/oauth/token", tokenParameters(flow, code));
        assertThat(denied.status()).isEqualTo(400);
        assertThat(denied.json().path("access_token").isMissingNode()).isTrue();
    }

    private static Map<String, String> sessionCookies(ApiClient browser) {
        return browser.cookies().entrySet().stream()
                .filter(cookie -> !ApiClient.CSRF_COOKIE.equals(cookie.getKey()))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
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
            String verifier = RecipeOAuthAcceptanceTest.verifier();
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
