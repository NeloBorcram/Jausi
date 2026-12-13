package at.jausi.account;

import static at.jausi.support.SessionCookies.assertNotIssued;
import static at.jausi.support.SessionCookies.assertRemoved;
import static at.jausi.support.SessionCookies.assertValidFor30Minutes;
import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * US-24 AK 4 (issue #96), docs/api.md "Sitzungscookie": the cookie outlives the browser and is
 * valid for 30 minutes after the last use, so every authenticated use issues it again.
 */
@ApiTest
class SessionCookieTest {
    private static final long RICE = 108;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void registrationIssuesCookieThatOutlivesTheBrowser() {
        ApiClient client = new ApiClient(port);

        ApiResponse registration =
                client.post(
                        "/api/account",
                        credentials(TestAccount.uniqueEmail(), TestAccount.DEFAULT_PASSWORD));

        assertThat(registration.status()).as(registration.toString()).isEqualTo(201);
        assertValidFor30Minutes(registration, client);
    }

    @Test
    void loginIssuesCookieThatOutlivesTheBrowser() {
        TestAccount account = TestAccount.register(port);
        ApiClient device = new ApiClient(port);

        ApiResponse login =
                device.post("/api/session", credentials(account.email(), account.password()));

        assertThat(login.status()).as(login.toString()).isEqualTo(200);
        assertValidFor30Minutes(login, device);
    }

    @Test
    void everyAuthenticatedUseIssuesTheSameCookieAgainWithFullLifetime() {
        ApiClient client = TestAccount.register(port).client();
        String id = client.cookies().get("SESSION");

        for (String path : List.of("/api/session", "/api/pantry", "/api/recipes", "/api/session")) {
            ApiResponse response = client.get(path);
            assertThat(response.status()).as(path + ": " + response).isEqualTo(200);
            assertValidFor30Minutes(response, client);
            assertThat(client.cookies()).as("id after " + path).containsEntry("SESSION", id);
        }
        ApiResponse change = client.put("/api/pantry/" + RICE, null);
        assertThat(change.status()).as(change.toString()).isEqualTo(200);
        assertValidFor30Minutes(change, client);
        assertThat(client.cookies()).containsEntry("SESSION", id);
    }

    @Test
    void useShortlyBeforeTheTimeoutExtendsSessionAndCookie() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        idleFor(account.email(), Duration.ofMinutes(29));
        long before = System.currentTimeMillis();

        ApiResponse response = client.get("/api/pantry");

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(
                        jdbc.queryForObject(
                                "select expiry_time from spring_session where principal_name = ?",
                                Long.class,
                                account.email()))
                .as("server timeout counts from the last use")
                .isGreaterThanOrEqualTo(before + Duration.ofMinutes(30).toMillis());
        assertValidFor30Minutes(response, client);
    }

    @Test
    void expiredSessionCookieIsNotRefreshed() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        idleFor(account.email(), Duration.ofMinutes(31));

        ApiResponse response = client.get("/api/session");

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertNotIssued(response);
    }

    @Test
    void unknownSessionCookieIsNotRefreshed() {
        ApiClient client = TestAccount.register(port).client();
        ApiClient replay = client.copy();
        assertThat(client.delete("/api/session").status()).isEqualTo(204);

        // The copy still holds the id of the session that no longer exists.
        for (String path : List.of("/api/session", "/api/pantry", "/")) {
            ApiClient old = replay.copy();
            assertNotIssued(old.get(path));
        }
    }

    @Test
    void logoutRemovesTheCookieAndDoesNotIssueItAgain() {
        ApiClient client = TestAccount.register(port).client();

        ApiResponse logout = client.delete("/api/session");

        assertThat(logout.status()).as(logout.toString()).isEqualTo(204);
        assertRemoved(logout, client);
        assertNotIssued(client.get("/api/session"));
        assertThat(client.cookies()).doesNotContainKey("SESSION");
    }

    @Test
    void accountDeletionRemovesTheCookieAndNoDeviceGetsItAgain() {
        TestAccount account = TestAccount.register(port);
        ApiClient client = account.client();
        ApiClient other = account.loginOnNewDevice(port);

        ApiResponse deletion =
                client.delete("/api/account", Map.of("password", account.password()));

        assertThat(deletion.status()).as(deletion.toString()).isEqualTo(204);
        assertRemoved(deletion, client);
        assertNotIssued(client.get("/api/session"));
        ApiResponse otherDevice = other.get("/api/session");
        assertThat(otherDevice.status()).as(otherDevice.toString()).isEqualTo(401);
        assertNotIssued(otherDevice);
    }

    @Test
    void switchingTheAccountIssuesTheNewSessionId() {
        TestAccount first = TestAccount.register(port);
        TestAccount second = TestAccount.register(port);
        ApiClient browser = first.client();
        String firstId = browser.cookies().get("SESSION");
        ApiClient oldCookies = browser.copy();

        ApiResponse login =
                browser.post("/api/session", credentials(second.email(), second.password()));

        assertThat(login.status()).as(login.toString()).isEqualTo(200);
        assertValidFor30Minutes(login, browser);
        String secondId = browser.cookies().get("SESSION");
        assertThat(secondId).isNotEqualTo(firstId);
        assertThat(
                        jdbc.queryForList(
                                "select session_id from spring_session where principal_name = ?",
                                String.class,
                                second.email()))
                .as("the cookie carries the id of a stored session of the new account")
                .contains(new String(Base64.getDecoder().decode(secondId), StandardCharsets.UTF_8));

        ApiResponse use = browser.get("/api/session");
        assertThat(use.json().path("email").asString("")).isEqualTo(second.email());
        assertValidFor30Minutes(use, browser);
        assertThat(browser.cookies()).containsEntry("SESSION", secondId);

        ApiResponse replay = oldCookies.get("/api/session");
        assertThat(replay.status()).as("old session id: " + replay).isEqualTo(401);
        assertNotIssued(replay);
    }

    /** Moves the account's only session into the past, as if it had not been used for this long. */
    private void idleFor(String email, Duration idle) {
        long lastAccess = System.currentTimeMillis() - idle.toMillis();
        assertThat(
                        jdbc.update(
                                "update spring_session set last_access_time = ?,"
                                        + " expiry_time = ? + max_inactive_interval * 1000 where principal_name = ?",
                                lastAccess,
                                lastAccess,
                                email))
                .isEqualTo(1);
    }
}
