package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/** The actual legacy-profile HTTP boundary must not trust role headers or account parameters. */
@ApiTest
class RoleBoundaryTest {
    @LocalServerPort int port;

    @Test
    void roleDiscoveryRequiresSessionAndDefaultsToUserForLegacyLogin() {
        assertThat(new ApiClient(port).get("/api/auth/permissions").status()).isEqualTo(401);
        ApiResponse permissions = TestAccount.register(port).client().get("/api/auth/permissions");
        assertThat(permissions.status()).isEqualTo(200);
        assertThat(permissions.json().path("roles")).hasSize(1);
        assertThat(permissions.json().path("adminConsole").isBoolean()).isTrue();
        assertThat(permissions.json().path("adminConsole").asBoolean()).isFalse();
        assertThat(permissions.json().path("roles").get(0).asString("")).isEqualTo("USER");
    }

    @Test
    void administrativePermissionsCannotBeSuppliedByRequest() {
        TestAccount legacy = TestAccount.register(port);
        ApiClient client = legacy.client().header("X-Role", "OWNER").header("X-User-Role", "ADMIN");
        ApiResponse permissions = client.get("/api/auth/permissions?role=OWNER&accountId=1");
        assertThat(permissions.status()).isEqualTo(200);
        assertThat(permissions.json().path("roles")).hasSize(1);
        assertThat(permissions.json().path("adminConsole").isBoolean()).isTrue();
        assertThat(permissions.json().path("adminConsole").asBoolean()).isFalse();
        assertThat(permissions.json().path("roles").get(0).asString("")).isEqualTo("USER");
    }
}
