package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;

/** US-23 AK 1–3: POST /api/account (issue #26). */
@ApiTest
class AccountRegistrationTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;

    @Test
    void registrationCreatesAccountLogsInAndReturnsNormalizedEmail() {
        String local = "lena-" + UUID.randomUUID();
        ApiClient client = new ApiClient(port);

        ApiResponse response =
                client.post(
                        "/api/account",
                        credentials("  " + local.toUpperCase() + "@Example.ORG ", "secret123"));

        String normalized = local + "@example.org";
        assertThat(response.status()).as(response.toString()).isEqualTo(201);
        assertThat(response.json().path("email").asString("")).isEqualTo(normalized);
        assertThat(response.json().has("password")).isFalse();
        assertThat(response.nonCsrfSetCookies()).as("session cookie").isNotEmpty();
        assertThat(accounts.findByEmail(normalized)).isPresent();

        ApiResponse session = client.get("/api/session");
        assertThat(session.status()).as(session.toString()).isEqualTo(200);
        assertThat(session.json().path("email").asString("")).isEqualTo(normalized);
    }

    @Test
    void newAccountStartsWithEmptyPantryAndRecipes() {
        TestAccount account = TestAccount.register(port);
        Long id = accounts.findByEmail(account.email()).orElseThrow().getId();

        assertThat(count("pantry_item", id)).isZero();
        assertThat(count("recipe", id)).isZero();
    }

    @Test
    void passwordIsStoredOnlyAsHash() {
        String email = TestAccount.uniqueEmail();
        String password = "plain-text-" + UUID.randomUUID();
        assertThat(new ApiClient(port).post("/api/account", credentials(email, password)).status())
                .isEqualTo(201);

        String hash = accounts.findByEmail(email).orElseThrow().getPasswordHash();
        assertThat(hash).isNotEqualTo(password).doesNotContain(password);
        assertThat(
                        PasswordEncoderFactories.createDelegatingPasswordEncoder()
                                .matches(password, hash))
                .as("hash is produced by the framework's password encoder")
                .isTrue();
    }

    @Test
    void duplicateEmailIgnoringCaseAndWhitespaceIsRejectedWithConflict() {
        String local = "lena-" + UUID.randomUUID();
        assertThat(
                        new ApiClient(port)
                                .post(
                                        "/api/account",
                                        credentials(local + "@example.org", "secret123"))
                                .status())
                .isEqualTo(201);

        ApiResponse duplicate =
                new ApiClient(port)
                        .post(
                                "/api/account",
                                credentials(
                                        " " + local.toUpperCase() + "@EXAMPLE.org  ",
                                        "other-secret"));

        assertThat(duplicate.status()).as(duplicate.toString()).isEqualTo(409);
        assertThat(duplicate.errorCode()).isEqualTo("CONFLICT");
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account where email = ?",
                                Long.class,
                                local + "@example.org"))
                .isEqualTo(1);
    }

    @Test
    void invalidEmailIsRejectedNamingTheField() {
        assertValidationError(credentials("not-an-email", "secret123"), "email", "INVALID_EMAIL");
    }

    @Test
    void passwordShorterThanEightCharactersIsRejectedNamingTheField() {
        assertValidationError(
                credentials(TestAccount.uniqueEmail(), "1234567"), "password", "TOO_SHORT");
    }

    @Test
    void passwordWithExactlyEightCharactersIsAccepted() {
        ApiResponse response =
                new ApiClient(port)
                        .post("/api/account", credentials(TestAccount.uniqueEmail(), "12345678"));
        assertThat(response.status()).as(response.toString()).isEqualTo(201);
    }

    @Test
    void missingFieldsAreRejectedAsRequired() {
        long before = accounts.count();
        ApiResponse response = new ApiClient(port).post("/api/account", Map.of());

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("email", "REQUIRED")).as(response.toString()).isTrue();
        assertThat(response.hasFieldError("password", "REQUIRED")).as(response.toString()).isTrue();
        assertThat(accounts.count()).isEqualTo(before);
    }

    @Test
    void blankEmailIsRejectedAsRequired() {
        assertValidationError(credentials("   ", "secret123"), "email", "REQUIRED");
    }

    private void assertValidationError(Map<String, String> body, String field, String reason) {
        long before = accounts.count();
        ApiClient client = new ApiClient(port);

        ApiResponse response = client.post("/api/account", body);

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError(field, reason)).as(response.toString()).isTrue();
        assertThat(accounts.count()).as("no account created").isEqualTo(before);
        assertThat(client.get("/api/session").status()).as("not logged in").isEqualTo(401);
    }

    private long count(String table, Long accountId) {
        return jdbc.queryForObject(
                "select count(*) from " + table + " where account_id = ?", Long.class, accountId);
    }
}
