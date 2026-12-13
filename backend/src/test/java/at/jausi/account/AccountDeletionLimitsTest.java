package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;

/** Issue #34: DELETE /api/account with a password beyond the hash limit is a validation error. */
@ApiTest
class AccountDeletionLimitsTest {
    @LocalServerPort int port;
    @Autowired AccountRepository accounts;

    @Test
    void deletingWithPasswordOver72BytesIsTooLongAndKeepsTheAccount() {
        TestAccount account = TestAccount.register(port);

        for (String password : new String[] {"ä".repeat(40), "p".repeat(100_000)}) {
            ApiResponse response =
                    account.client().delete("/api/account", Map.of("password", password));
            assertThat(response.status()).as(response.toString()).isEqualTo(400);
            assertThat(response.errorCode()).isEqualTo("VALIDATION");
            assertThat(response.hasFieldError("password", "TOO_LONG"))
                    .as(response.toString())
                    .isTrue();
        }

        assertThat(accounts.findByEmail(account.email())).isPresent();
        assertThat(account.client().get("/api/session").status()).isEqualTo(200);
    }
}
