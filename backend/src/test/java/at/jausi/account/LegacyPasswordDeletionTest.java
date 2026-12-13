package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Issue #34: passwords of 65 to 72 characters were allowed before the limit of 64 and still work
 * for login, so the owner must still be able to delete the account with them.
 */
@ApiTest
class LegacyPasswordDeletionTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired AccountRepository accounts;

    private String insertAccountWithPassword(String password) {
        String email = TestAccount.uniqueEmail();
        jdbc.update(
                "insert into account (email, password_hash) values (?, ?)",
                email,
                passwordEncoder.encode(password));
        return email;
    }

    @Test
    void accountWithLegacyPasswordOf65To72CharactersCanBeDeleted() {
        for (int length : new int[] {65, 72}) {
            String password = "q".repeat(length);
            String email = insertAccountWithPassword(password);
            ApiClient client = new ApiClient(port);
            ApiResponse login = client.post("/api/session", credentials(email, password));
            assertThat(login.status())
                    .as("login with %d characters: %s", length, login)
                    .isEqualTo(200);

            ApiResponse deletion = client.delete("/api/account", Map.of("password", password));

            assertThat(deletion.status())
                    .as("deletion with %d characters: %s", length, deletion)
                    .isEqualTo(204);
            assertThat(accounts.findByEmail(email)).isEmpty();
        }
    }

    @Test
    void deletionWithMoreThan72BytesIsStillTooLong() {
        String email = insertAccountWithPassword("q".repeat(72));
        ApiClient client = new ApiClient(port);
        assertThat(client.post("/api/session", credentials(email, "q".repeat(72))).status())
                .isEqualTo(200);

        ApiResponse response = client.delete("/api/account", Map.of("password", "q".repeat(73)));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.hasFieldError("password", "TOO_LONG")).as(response.toString()).isTrue();
        assertThat(accounts.findByEmail(email)).isPresent();
    }
}
