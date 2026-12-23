package at.jausi.security;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/** Normal deployments must keep the existing account and session flows without an IdP. */
@ApiTest
class IdentityDisabledTest {
    @LocalServerPort int port;

    @Test
    void publicOptionsDoNotEnableIdentityOrMigration() {
        assertDisabledOptions(new ApiClient(port));
        assertDisabledOptions(TestAccount.register(port).client());
    }

    @Test
    void migrationCannotBeStartedEvenWithAValidLegacySession() {
        TestAccount account = TestAccount.register(port);

        ApiResponse response = account.client().post("/api/auth/migrate", null);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(account.client().get("/api/session").status()).isEqualTo(200);
        assertThat(account.loginOnNewDevice(port).get("/api/session").status()).isEqualTo(200);
    }

    @Test
    void legacyRegistrationLoginLogoutAndDeletionStillWork() {
        TestAccount account = TestAccount.register(port);
        ApiClient device = account.loginOnNewDevice(port);

        assertThat(device.get("/api/session").status()).isEqualTo(200);
        assertThat(device.delete("/api/session").status()).isEqualTo(204);
        assertThat(device.get("/api/session").status()).isEqualTo(401);
        ApiResponse deletion =
                account.client().delete("/api/account", Map.of("password", account.password()));
        assertThat(deletion.status()).isEqualTo(204);
        assertThat(account.client().get("/api/session").status()).isEqualTo(401);
    }

    private static void assertDisabledOptions(ApiClient client) {
        ApiResponse response = client.get("/api/auth/options");
        assertThat(response.status()).isEqualTo(200);
        for (String option : new String[] {"enabled", "canMigrate", "linked"}) {
            assertThat(response.json().path(option).isBoolean()).as(option).isTrue();
            assertThat(response.json().path(option).asBoolean()).as(option).isFalse();
        }
    }
}
