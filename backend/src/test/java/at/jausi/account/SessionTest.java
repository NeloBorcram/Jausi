package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/** US-24 AK 2 to AK 4: POST, GET and DELETE /api/session (issue #26). */
@ApiTest
class SessionTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void loginWithCorrectCredentialsReturnsAccountAndStartsSession() {
        TestAccount account = TestAccount.register(port);
        ApiClient device = new ApiClient(port);

        ApiResponse login =
                device.post(
                        "/api/session",
                        credentials(
                                "  " + account.email().toUpperCase() + " ", account.password()));

        assertThat(login.status()).as(login.toString()).isEqualTo(200);
        assertThat(login.json().path("email").asString("")).isEqualTo(account.email());
        assertThat(login.nonCsrfSetCookies()).as("session cookie").isNotEmpty();
        ApiResponse session = device.get("/api/session");
        assertThat(session.status()).as(session.toString()).isEqualTo(200);
        assertThat(session.json().path("email").asString("")).isEqualTo(account.email());
        assertThat(login.json().path("accountId").asString(""))
                .matches("[1-9][0-9]{0,18}")
                .isEqualTo(session.json().path("accountId").asString(""));
    }

    @Test
    void sessionCookieIsHttpOnlyAndSameSiteLax() {
        TestAccount account = TestAccount.register(port);
        ApiResponse login =
                new ApiClient(port)
                        .post("/api/session", credentials(account.email(), account.password()));

        assertThat(login.status()).as(login.toString()).isEqualTo(200);
        assertThat(login.nonCsrfSetCookies())
                .isNotEmpty()
                .allSatisfy(cookie -> {
                    assertThat(cookie).containsIgnoringCase("HttpOnly");
                    assertThat(cookie).containsIgnoringCase("SameSite=Lax");
                });
    }

    @Test
    void wrongPasswordAndUnknownEmailFailIdenticallyWithoutRevealingWhich() {
        TestAccount account = TestAccount.register(port);

        ApiResponse wrongPassword =
                new ApiClient(port)
                        .post("/api/session", credentials(account.email(), "wrong-password"));
        ApiResponse unknownEmail =
                new ApiClient(port)
                        .post(
                                "/api/session",
                                credentials(TestAccount.uniqueEmail(), account.password()));

        for (ApiResponse response : new ApiResponse[] {wrongPassword, unknownEmail}) {
            assertThat(response.status()).as(response.toString()).isEqualTo(401);
            assertThat(response.errorCode()).isEqualTo("LOGIN_FAILED");
            assertThat(response.json().path("error").has("fields")).isFalse();
        }
        assertThat(wrongPassword.body()).isEqualTo(unknownEmail.body());
    }

    @Test
    void failedLoginDoesNotStartSession() {
        TestAccount account = TestAccount.register(port);
        ApiClient device = new ApiClient(port);

        device.post("/api/session", credentials(account.email(), "wrong-password"));

        assertThat(device.get("/api/session").status()).isEqualTo(401);
    }

    @Test
    void sessionCheckWithoutLoginIsUnauthenticated() {
        ApiResponse response = new ApiClient(port).get("/api/session");

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void logoutEndsSessionAndOldCookieNoLongerWorks() {
        TestAccount account = TestAccount.register(port);
        ApiClient device = account.loginOnNewDevice(port);
        ApiClient oldCookies = device.copy();

        ApiResponse logout = device.delete("/api/session");

        assertThat(logout.status()).as(logout.toString()).isEqualTo(204);
        assertThat(device.get("/api/session").status()).isEqualTo(401);
        ApiResponse replay = oldCookies.get("/api/session");
        assertThat(replay.status()).as("old session cookie after logout").isEqualTo(401);
        assertThat(replay.errorCode()).isEqualTo("UNAUTHENTICATED");
        assertThat(account.client().get("/api/session").status())
                .as("other device stays logged in")
                .isEqualTo(200);
    }

    @Test
    void afterLogoutTheSameTabCanLogInAgainWithoutAnExtraRequest() {
        TestAccount account = TestAccount.register(port);
        ApiClient tab = account.client();
        String oldToken = tab.csrfToken();

        ApiResponse logout = tab.delete("/api/session");

        assertThat(logout.status()).as(logout.toString()).isEqualTo(204);
        // The web app sends only what the cookie holds; it does not fetch a token first.
        assertThat(tab.cookies()).as("CSRF cookie after logout").containsKey(ApiClient.CSRF_COOKIE);
        assertThat(tab.cookies().get(ApiClient.CSRF_COOKIE))
                .as("token is renewed")
                .isNotEqualTo(oldToken);
        ApiResponse login =
                tab.post("/api/session", credentials(account.email(), account.password()));
        assertThat(login.status()).as(login.toString()).isEqualTo(200);
    }

    @Test
    void logoutWithoutSessionIsUnauthenticated() {
        ApiResponse response = new ApiClient(port).delete("/api/session");

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void sessionIsStoredInDatabaseWithThirtyMinutesInactivityTimeout() {
        TestAccount account = TestAccount.register(port);
        account.loginOnNewDevice(port);

        // Spring Session JDBC: sessions survive restarts; principal_name is the normalized e-mail.
        assertThat(
                        jdbc.queryForList(
                                "select max_inactive_interval from spring_session where principal_name = ?",
                                Integer.class,
                                account.email()))
                .as("one row per session (registration and login)")
                .hasSize(2)
                .containsOnly(30 * 60);
    }
}
