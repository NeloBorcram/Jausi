package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/** Actual HTTP boundary rejects anonymous and spoofed legacy sessions. */
@ApiTest
class AdminUserDirectoryBoundaryTest {
    @LocalServerPort int port;

    @Test
    void anonymousCannotSearchDirectory() {
        assertThat(new ApiClient(port).get("/api/admin/users?q=test&limit=1").status())
                .isEqualTo(401);
    }

    @Test
    void roleHeadersAndQueryParametersCannotEnableDirectoryForLegacyUser() {
        var client =
                TestAccount.register(port)
                        .client()
                        .header("X-Role", "OWNER")
                        .header("X-User-Role", "ADMIN");
        var result = client.get("/api/admin/users?q=test&limit=1&role=OWNER&accountId=1");
        assertThat(result.status()).isEqualTo(403);
        assertThat(result.json().has("users")).isFalse();
        assertThat(result.json().has("truncated")).isFalse();
    }
}
