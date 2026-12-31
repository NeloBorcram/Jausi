package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.JsonNode;

/**
 * #663: regression of the public PAT API over HTTP using the real filter chains, PostgreSQL,
 * controllers and token persistence. Only OIDC login setup and the external directory transport are
 * synthetic; no production identity provider, users or tokens are used.
 */
@ApiTest
@Import(PersonalAccessTokenHttpTest.IdentityFixture.class)
@TestPropertySource(
        properties = {
            "jausi.identity.enabled=true",
            "jausi.identity.strict-session-validation=true",
            "jausi.identity.live-session-source-enabled=true",
            "jausi.identity.live-role-source-enabled=true",
            "spring.security.oauth2.client.provider.keycloak.issuer-uri=https://auth-staging.jausi.at/realms/jausi",
            "spring.security.oauth2.client.registration.keycloak.client-id=jausi"
        })
class PersonalAccessTokenHttpTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String TOKENS = "/api/account/personal-access-tokens";
    private static final String RECIPES = "/api/recipes";
    private static final String INGREDIENTS = "/api/ingredients?search=Reis";
    private static final List<String> FULL_SCOPES =
            List.of(
                    "ingredients:read",
                    "recipes:read",
                    "recipes:write",
                    "pantry:read",
                    "pantry:write",
                    "shopping:read",
                    "shopping:write",
                    "household:read",
                    "household:pantry:write");

    @LocalServerPort int port;
    @Autowired AccountRepository accounts;
    @Autowired FindByIndexNameSessionRepository<? extends Session> sessions;
    @Autowired CookieSerializer sessionCookie;
    @MockitoBean KeycloakSessionClient directory;

    @Test
    void fullTokenCanReadCreateUpdateAndIsImmediatelyRejectedAfterOwnerRevokesIt() {
        var owner = linkedBrowser(AppRole.OWNER);
        var issued = issue(owner, FULL_SCOPES);
        var api = bearer(issued);
        assertDenied(new ApiClient(port).get(RECIPES), 401, "UNAUTHENTICATED");
        long rice = riceId(api);
        assertThat(api.get(RECIPES).status()).isEqualTo(200);
        assertThat(api.get(RECIPES).json()).isEmpty();

        var created = api.send("POST", RECIPES, recipe("Rice", rice, 20), false);
        assertThat(created.status()).isEqualTo(201);
        long id = created.json().path("id").asLong();
        assertThat(id).isPositive();
        String path = RECIPES + "/" + id;
        var edited = api.send("PUT", path, recipe("Rice with vegetables", rice, 25), false);
        assertThat(edited.status()).isEqualTo(200);
        assertThat(edited.json().path("id").asLong()).isEqualTo(id);
        var read = api.get(path);
        assertThat(read.status()).isEqualTo(200);
        assertThat(read.json()).isEqualTo(edited.json());
        assertThat(read.json().path("name").asString()).isEqualTo("Rice with vegetables");
        assertThat(read.json().path("preparationMinutes").asInt()).isEqualTo(25);
        assertThat(read.headers().firstValue("Cache-Control")).hasValue("no-store");
        assertThat(api.cookies()).isEmpty();
        assertThat(api.get(RECIPES).json()).hasSize(1);
        assertThat(proxyHeader(issued).get(path).status()).isEqualTo(200);

        // A PAT is never a browser session or administrative credential, even at full scope.
        assertDenied(api.get(TOKENS), 403, "FORBIDDEN");
        assertDenied(api.get("/api/admin/personal-access-token-policy"), 403, "FORBIDDEN");
        var listed = owner.get(TOKENS);
        assertThat(listed.status()).isEqualTo(200);
        assertThat(listed.json().path("tokens")).hasSize(1);
        assertThat(listed.json().path("tokens").get(0).has("token")).isFalse();
        assertThat(listed.body().contains(issued.secret())).isFalse();

        assertThat(owner.delete(TOKENS + "/" + issued.id()).status()).isEqualTo(204);
        // No sleep, eventual polling or replacement token: reuse the same authenticated client.
        assertDenied(api.get(RECIPES), 401, "UNAUTHENTICATED");
        var rejected = api.get(path);
        assertDenied(rejected, 401, "UNAUTHENTICATED");
        assertThat(rejected.headers().firstValue("WWW-Authenticate")).hasValue("Bearer");
        assertThat(rejected.headers().firstValue("Cache-Control")).hasValue("no-store");
        assertDenied(api.get(INGREDIENTS), 401, "UNAUTHENTICATED");
        var rejectedUpdate = api.send("PUT", path, recipe("Must not change", rice, 30), false);
        assertDenied(rejectedUpdate, 401, "UNAUTHENTICATED");
        assertDenied(proxyHeader(issued).get(path), 401, "UNAUTHENTICATED");
        assertThat(owner.get(path).json()).isEqualTo(read.json());
        assertThat(owner.get(TOKENS).json().path("tokens")).isEmpty();
    }

    @Test
    void restrictedScopesDoNotAuthorizeUnrelatedReadsWritesOrTokenAdministration() {
        var owner = linkedBrowser(AppRole.MODERATOR);
        long rice = riceId(owner);
        var created = owner.post(RECIPES, recipe("Original", rice, 15));
        assertThat(created.status()).isEqualTo(201);
        String path = RECIPES + "/" + created.json().path("id").asLong();
        var readOnly = bearer(issue(owner, List.of("recipes:read")));
        assertThat(readOnly.get(RECIPES).status()).isEqualTo(200);
        assertThat(readOnly.get(path).json()).isEqualTo(created.json());
        assertDenied(readOnly.get(INGREDIENTS), 403, "FORBIDDEN");
        assertDenied(readOnly.get("/api/pantry"), 403, "FORBIDDEN");
        var change = recipe("Denied", rice, 20);
        assertDenied(readOnly.send("POST", RECIPES, change, false), 403, "FORBIDDEN");
        assertDenied(readOnly.send("PUT", path, change, false), 403, "FORBIDDEN");
        assertDenied(readOnly.send("DELETE", path, null, false), 403, "FORBIDDEN");
        assertDenied(readOnly.get(TOKENS), 403, "FORBIDDEN");
        var tokenRequest = tokenRequest(List.of("recipes:write"));
        assertDenied(readOnly.send("POST", TOKENS, tokenRequest, false), 403, "FORBIDDEN");

        var ingredientsOnly = issue(owner, List.of("ingredients:read"));
        assertThat(bearer(ingredientsOnly).get(INGREDIENTS).status()).isEqualTo(200);
        assertThat(proxyHeader(ingredientsOnly).get(INGREDIENTS).status()).isEqualTo(200);
        assertDenied(bearer(ingredientsOnly).get(RECIPES), 403, "FORBIDDEN");
        assertDenied(proxyHeader(ingredientsOnly).get(path), 403, "FORBIDDEN");
        assertThat(owner.get(RECIPES).json()).hasSize(1);
        assertThat(owner.get(path).json()).isEqualTo(created.json());

        var writeOnly = bearer(issue(owner, List.of("recipes:write")));
        assertDenied(writeOnly.get(RECIPES), 403, "FORBIDDEN");
        var second = writeOnly.send("POST", RECIPES, recipe("Write only", rice, 10), false);
        assertThat(second.status()).isEqualTo(201);
        String secondPath = RECIPES + "/" + second.json().path("id").asLong();
        assertDenied(writeOnly.get(secondPath), 403, "FORBIDDEN");
    }

    @Test
    void separateAccountsCannotReadUpdateOrRevokeEachOthersResources() {
        var alice = linkedBrowser(AppRole.ADMIN);
        var bob = linkedBrowser(AppRole.OWNER);
        var aliceGrant = issue(alice, FULL_SCOPES);
        var bobGrant = issue(bob, FULL_SCOPES);
        var aliceApi = bearer(aliceGrant);
        var bobApi = bearer(bobGrant);
        long rice = riceId(aliceApi);
        var created = aliceApi.send("POST", RECIPES, recipe("Private", rice, 20), false);
        assertThat(created.status()).isEqualTo(201);
        String path = RECIPES + "/" + created.json().path("id").asLong();
        assertThat(bobApi.get(RECIPES).status()).isEqualTo(200);
        assertThat(bobApi.get(RECIPES).json()).isEmpty();
        assertDenied(bobApi.get(path), 404, "NOT_FOUND");
        var foreignUpdate = bobApi.send("PUT", path, recipe("Foreign update", rice, 30), false);
        assertDenied(foreignUpdate, 404, "NOT_FOUND");
        assertDenied(bobApi.send("DELETE", path, null, false), 404, "NOT_FOUND");
        assertDenied(bob.delete(TOKENS + "/" + aliceGrant.id()), 404, "NOT_FOUND");
        assertThat(aliceApi.get(path).json()).isEqualTo(created.json());

        assertThat(alice.delete(TOKENS + "/" + aliceGrant.id()).status()).isEqualTo(204);
        assertDenied(aliceApi.get(path), 401, "UNAUTHENTICATED");
        assertThat(bobApi.get(RECIPES).status()).isEqualTo(200);
    }

    @Test
    void invalidAndAmbiguousPatCredentialsNeverFallBackToABrowserSession() {
        var owner = linkedBrowser(AppRole.OWNER);
        var grant = issue(owner, List.of("recipes:read"));
        assertThat(owner.get(RECIPES).status()).isEqualTo(200);
        assertThat(bearer(grant).get(RECIPES).status()).isEqualTo(200);
        String unknown =
                "jp_" + Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32]);
        var invalid = new ApiClient(port).header("Authorization", "Bearer " + unknown);
        assertDenied(invalid.get(RECIPES), 401, "UNAUTHENTICATED");
        var withSession = owner.copy().header("Authorization", "Bearer " + unknown);
        assertDenied(withSession.get(RECIPES), 401, "UNAUTHENTICATED");
        var both = bearer(grant).header("X-Jausi-PAT", grant.secret());
        assertDenied(both.get(RECIPES), 401, "UNAUTHENTICATED");
    }

    private ApiClient linkedBrowser(AppRole role) {
        String subject = UUID.randomUUID().toString();
        String email = subject + "@example.org";
        String sid = UUID.randomUUID().toString();
        var account = new Account(email, null);
        account.linkIdentity(ISSUER, subject);
        long id = accounts.saveAndFlush(account).getId();
        Set<AppRole> roles = Set.of(AppRole.USER, role);
        when(directory.userEnabled(subject)).thenReturn(true);
        when(directory.clientSessionActive(subject, sid, "jausi")).thenReturn(true);
        when(directory.clientRoles(subject, "jausi")).thenReturn(roles);
        when(directory.directoryUser(subject, email))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, roles));
        Instant now = Instant.now();
        var claims = new HashMap<String, Object>();
        claims.put("iss", ISSUER);
        claims.put("sub", subject);
        claims.put("aud", List.of("jausi"));
        claims.put("sid", sid);
        claims.put("email", email);
        claims.put("email_verified", true);
        claims.put("resource_access", Map.of("jausi", Map.of("roles", List.of(role.name()))));
        claims.put("acr", "2");
        claims.put("amr", List.of("otp"));
        claims.put("auth_time", now.getEpochSecond());
        var idToken = new OidcIdToken("synthetic-id-token", now, now.plusSeconds(3600), claims);
        var authorities = List.of(new SimpleGrantedAuthority("ROLE_USER"));
        var principal = new LinkedOidcUser(new DefaultOidcUser(authorities, idToken), id);
        return sessionBrowser(sessions, principal);
    }

    private <S extends Session> ApiClient sessionBrowser(
            FindByIndexNameSessionRepository<S> repository, LinkedOidcUser principal) {
        S session = repository.createSession();
        var authentication =
                UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of());
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(authentication));
        repository.save(session);
        // Use the application's actual cookie serializer instead of assuming the encoding.
        var request = new MockHttpServletRequest();
        var response = new MockHttpServletResponse();
        var cookieValue = new CookieSerializer.CookieValue(request, response, session.getId());
        sessionCookie.writeCookieValue(cookieValue);
        String cookie = response.getHeader("Set-Cookie");
        assertThat(cookie).startsWith("SESSION=");
        String[] parts = cookie.split(";", 2)[0].split("=", 2);
        return new ApiClient(port).cookie(parts[0], parts[1]);
    }

    private record Grant(String id, String secret) {
        @Override
        public String toString() {
            return "Synthetic PAT " + id;
        }
    }

    private Grant issue(ApiClient browser, List<String> scopes) {
        var response = browser.post(TOKENS, tokenRequest(scopes));
        assertThat(response.status()).isEqualTo(201);
        JsonNode grant = response.json();
        String secret = grant.path("token").asString();
        assertThat(secret.matches("jp_[A-Za-z0-9_-]{43}")).isTrue();
        assertThat(grant.path("id").asString()).isNotBlank();
        var granted = new ArrayList<String>();
        for (JsonNode scope : grant.path("scopes")) granted.add(scope.asString());
        assertThat(granted).containsExactlyInAnyOrderElementsOf(scopes);
        assertThat(response.headers().firstValue("Cache-Control")).hasValue("no-store");
        return new Grant(grant.path("id").asString(), secret);
    }

    private static Map<String, Object> tokenRequest(List<String> scopes) {
        return Map.of("name", "API regression", "scopes", scopes, "validityHours", 1);
    }

    private ApiClient bearer(Grant grant) {
        return new ApiClient(port).header("Authorization", "Bearer " + grant.secret());
    }

    private ApiClient proxyHeader(Grant grant) {
        return new ApiClient(port).header("X-Jausi-PAT", grant.secret());
    }

    private static long riceId(ApiClient client) {
        var response = client.get(INGREDIENTS);
        assertThat(response.status()).isEqualTo(200);
        for (JsonNode ingredient : response.json()) {
            if ("Reis".equals(ingredient.path("name").asString())) {
                return ingredient.path("id").asLong();
            }
        }
        throw new AssertionError("Synthetic catalogue fixture has no rice");
    }

    private static Map<String, Object> recipe(String name, long rice, int minutes) {
        var recipe = new HashMap<String, Object>();
        recipe.put("name", name);
        recipe.put("ingredients", List.of(Map.of("ingredientId", rice, "quantity", "150 g")));
        recipe.put("instructions", "Cook the rice.");
        recipe.put("servings", 2);
        recipe.put("preparationMinutes", minutes);
        return recipe;
    }

    private static void assertDenied(ApiResponse response, int status, String code) {
        assertThat(response.status()).isEqualTo(status);
        assertThat(response.errorCode()).isEqualTo(code);
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class IdentityFixture {
        @Bean
        ClientRegistrationRepository syntheticRegistration() {
            // No OIDC network discovery or real authentication; seed the validated session.
            var registration =
                    ClientRegistration.withRegistrationId("keycloak")
                            .clientId("jausi")
                            .clientSecret("fixture-only")
                            .clientAuthenticationMethod(
                                    ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                            .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
                            .scope("openid")
                            .authorizationUri("https://idp.invalid/authorize")
                            .tokenUri("https://idp.invalid/token")
                            .jwkSetUri("https://idp.invalid/keys")
                            .issuerUri(ISSUER)
                            .build();
            return new InMemoryClientRegistrationRepository(registration);
        }
    }
}
