package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

/** Deleting an account (with active sessions) must work with a single database connection. */
@ApiTest
@TestPropertySource(
        properties = {
            "spring.datasource.hikari.maximum-pool-size=1",
            "spring.datasource.hikari.connection-timeout=3000"
        })
class AccountDeletionSingleConnectionTest {
    @LocalServerPort int port;

    @Test
    void deletingAccountWithActiveSessionsSucceedsWithPoolOfOne() {
        TestAccount account = TestAccount.register(port);
        ApiClient secondDevice = account.loginOnNewDevice(port);

        ApiResponse response =
                assertTimeoutPreemptively(
                        Duration.ofSeconds(15),
                        () ->
                                account.client()
                                        .delete(
                                                "/api/account",
                                                Map.of("password", account.password())));

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
        assertThat(secondDevice.get("/api/session").status()).isEqualTo(401);
    }
}
