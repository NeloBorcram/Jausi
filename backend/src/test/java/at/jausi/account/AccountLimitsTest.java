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

/** Issue #34: e-mail up to 254 characters, password up to 64 characters and 72 bytes (UTF-8). */
@ApiTest
class AccountLimitsTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;

    /**
     * Unique, valid address of exactly {@code length} characters (local part 64, labels up to 63).
     */
    private static String emailOfLength(int length) {
        String local = (UUID.randomUUID().toString().replace("-", "") + "a".repeat(32));
        String domain =
                "b".repeat(63) + "." + "c".repeat(63) + "." + "d".repeat(length - 197) + ".org";
        String email = local + "@" + domain;
        assertThat(email).hasSize(length);
        return email;
    }

    private ApiResponse register(String email, String password) {
        return new ApiClient(port).post("/api/account", credentials(email, password));
    }

    private void assertTooLong(ApiResponse response, String field) {
        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError(field, "TOO_LONG")).as(response.toString()).isTrue();
    }

    private long sessions(String email) {
        return jdbc.queryForObject(
                "select count(*) from spring_session where principal_name = ?", Long.class, email);
    }

    @Test
    void emailWith254CharactersWorksFromRegistrationToAccountDeletion() {
        String email = emailOfLength(254);
        ApiClient first = new ApiClient(port);
        ApiResponse registration =
                first.post("/api/account", credentials(email, TestAccount.DEFAULT_PASSWORD));
        assertThat(registration.status()).as(registration.toString()).isEqualTo(201);
        assertThat(registration.json().path("email").asString("")).isEqualTo(email);
        assertThat(accounts.findByEmail(email)).isPresent();

        ApiClient device = new ApiClient(port);
        ApiResponse login =
                device.post("/api/session", credentials(email, TestAccount.DEFAULT_PASSWORD));
        assertThat(login.status()).as(login.toString()).isEqualTo(200);
        assertThat(device.get("/api/session").status()).isEqualTo(200);
        assertThat(sessions(email)).as("registration and login session stored").isEqualTo(2);

        ApiResponse deletion =
                first.delete("/api/account", Map.of("password", TestAccount.DEFAULT_PASSWORD));
        assertThat(deletion.status()).as(deletion.toString()).isEqualTo(204);
        assertThat(accounts.findByEmail(email)).isEmpty();
        assertThat(sessions(email)).as("sessions removed with the account").isZero();
        assertThat(device.get("/api/session").status()).isEqualTo(401);
    }

    @Test
    void emailWith255CharactersIsRejectedAsTooLongAndCreatesNoAccount() {
        String email = emailOfLength(255);

        ApiResponse response = register(email, TestAccount.DEFAULT_PASSWORD);

        assertTooLong(response, "email");
        assertThat(accounts.findByEmail(email)).isEmpty();
        assertThat(sessions(email)).isZero();
    }

    @Test
    void passwordWith64AsciiCharactersWorksAndCanLogIn() {
        String email = TestAccount.uniqueEmail();
        String password = "p".repeat(64);

        ApiResponse registration = register(email, password);
        assertThat(registration.status()).as(registration.toString()).isEqualTo(201);

        ApiResponse login = new ApiClient(port).post("/api/session", credentials(email, password));
        assertThat(login.status()).as(login.toString()).isEqualTo(200);
    }

    @Test
    void passwordWith65CharactersIsRejectedAsTooLong() {
        String email = TestAccount.uniqueEmail();

        assertTooLong(register(email, "p".repeat(65)), "password");
        assertThat(accounts.findByEmail(email)).isEmpty();
    }

    @Test
    void veryLongPasswordIsRejectedAsTooLongNotAServerError() {
        assertTooLong(register(TestAccount.uniqueEmail(), "p".repeat(100_000)), "password");
    }

    @Test
    void passwordWithMoreThan72BytesButFewerThan64CharactersIsRejectedAsTooLong() {
        String email = TestAccount.uniqueEmail();
        String password = "ä".repeat(40); // 40 characters, 80 bytes in UTF-8

        assertTooLong(register(email, password), "password");
        assertThat(accounts.findByEmail(email)).isEmpty();
    }

    @Test
    void passwordWithExactly72BytesWorksAndWith73BytesIsTooLong() {
        String exact = "ä".repeat(36); // 36 characters, 72 bytes
        String email = TestAccount.uniqueEmail();
        ApiResponse registration = register(email, exact);
        assertThat(registration.status()).as(registration.toString()).isEqualTo(201);
        assertThat(new ApiClient(port).post("/api/session", credentials(email, exact)).status())
                .isEqualTo(200);

        assertTooLong(register(TestAccount.uniqueEmail(), exact + "a"), "password"); // 73 bytes
    }

    @Test
    void loginWithOverlongPasswordAnswersLoginFailedNotAnError() {
        TestAccount account = TestAccount.register(port);

        for (String password : new String[] {"p".repeat(65), "p".repeat(100_000), "ä".repeat(40)}) {
            ApiResponse response =
                    new ApiClient(port)
                            .post("/api/session", credentials(account.email(), password));
            assertThat(response.status()).as(response.toString()).isEqualTo(401);
            assertThat(response.errorCode()).isEqualTo("LOGIN_FAILED");
        }
    }
}
