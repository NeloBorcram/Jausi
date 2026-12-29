package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Final access rules of SecurityConfiguration (issue #26): only /api/** needs a session, except
 * registration and login; every other path is static content or a route of the web app.
 */
@ApiTest
class SecurityRulesTest {
    private static final String INDEX_MARKER = "jausi-spa-index";

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void swaggerIsNotPublicOrAnSpaFallbackByDefault() {
        var client = new ApiClient(port);
        for (String path :
                new String[] {
                    "/swagger",
                    "/swagger/",
                    "/swagger/openapi.yaml",
                    "/swagger/swagger-ui-bundle.js",
                    "/swagger/unknown/path"
                }) {
            assertThat(client.get(path).status()).as(path).isEqualTo(404);
        }
        assertThat(client.get("/webjars/swagger-ui/5.36.0/swagger-ui-bundle.js").status())
                .isEqualTo(401);
    }

    @Test
    void apiWithoutSessionAnswersUnauthenticatedWithErrorBody() {
        ApiResponse response = new ApiClient(port).get("/api/pantry");

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
        assertThat(response.headers().firstValue("location"))
                .as("no redirect to a login page")
                .isEmpty();
    }

    @Test
    void featureExposureRequiresSession() {
        var response = new ApiClient(port).get("/api/auth/features");

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void featureExposureReturnsFullProductDefaultsWithoutChangingRights() {
        var account = TestAccount.register(port);
        var client = account.client();
        var before = client.get("/api/auth/permissions");

        var response = client.get("/api/auth/features");

        assertThat(response.status()).isEqualTo(200);
        assertThat(response.headers().firstValue("cache-control")).contains("no-store");
        assertThat(response.json().size()).isEqualTo(3);
        assertThat(response.json().path("preferenceWizard").asBoolean()).isTrue();
        assertThat(response.json().path("experienceFlags").size()).isEqualTo(4);
        var flags = response.json().path("experienceFlags");
        assertThat(flags.path("starter-catalog").asBoolean()).isTrue();
        assertThat(flags.path("starter-variants").asBoolean()).isTrue();
        assertThat(flags.path("starter-pantry-matching").asBoolean()).isTrue();
        assertThat(flags.path("pantry-quick-start").asBoolean()).isTrue();
        assertThat(response.json().path("developerPreview").isBoolean()).isTrue();
        assertThat(response.json().path("developerPreview").asBoolean()).isFalse();
        assertThat(client.get("/api/auth/permissions").json()).isEqualTo(before.json());
    }

    @Test
    void unknownApiPathWithoutSessionIsUnauthenticatedNotTheWebApp() {
        ApiResponse response = new ApiClient(port).get("/api/does-not-exist");

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.body()).doesNotContain(INDEX_MARKER);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/",
                "/pantry",
                "/recipes/5",
                "/recipes/5/edit",
                "/privacy",
                "/imprint",
                "/login"
            })
    void routesOfTheWebAppAreServedAsIndexWithoutLogin(String path) {
        ApiResponse response = new ApiClient(port).send("GET", path, null, false);

        assertThat(response.status()).as(path).isEqualTo(200);
        assertThat(response.body()).as(path).contains(INDEX_MARKER);
    }

    @Test
    void registrationWithoutCsrfTokenIsForbidden() {
        String email = TestAccount.uniqueEmail();

        ApiResponse response =
                new ApiClient(port)
                        .send("POST", "/api/account", credentials(email, "secret123"), false);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account where email = ?", Long.class, email))
                .isZero();
    }

    @Test
    void loginWithoutCsrfTokenIsForbidden() {
        TestAccount account = TestAccount.register(port);

        ApiResponse response =
                new ApiClient(port)
                        .send(
                                "POST",
                                "/api/session",
                                credentials(account.email(), account.password()),
                                false);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
    }

    @Test
    void mutatingRequestOfLoggedInAccountWithoutCsrfTokenIsForbidden() {
        TestAccount account = TestAccount.register(port);

        ApiResponse response = account.client().send("DELETE", "/api/session", null, false);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(account.client().get("/api/session").status())
                .as("still logged in")
                .isEqualTo(200);
    }

    @Test
    void csrfTokenIsIssuedAsReadableCookie() {
        ApiClient client = new ApiClient(port);

        assertThat(client.csrfToken()).as("cookie " + ApiClient.CSRF_COOKIE).isNotBlank();
    }
}
