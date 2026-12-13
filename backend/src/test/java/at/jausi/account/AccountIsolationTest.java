package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TwoAccounts;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * NFR-06 "a second account sees nothing", applied to the session; template for pantry and recipes.
 */
@ApiTest
class AccountIsolationTest {
    @LocalServerPort int port;

    @Test
    void sessionCheckNeverReturnsTheOtherAccount() {
        TwoAccounts accounts = TwoAccounts.register(port);

        ApiResponse own = accounts.other().client().get("/api/session");

        assertThat(own.status()).as(own.toString()).isEqualTo(200);
        assertThat(own.json().path("email").asString("")).isEqualTo(accounts.other().email());
        accounts.assertOtherSeesNothing("/api/session");
    }
}
