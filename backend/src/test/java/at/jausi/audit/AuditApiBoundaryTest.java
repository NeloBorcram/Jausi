package at.jausi.audit;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * Administrative audit API is disabled until release approval; no ordinary role can read/write it.
 */
@ApiTest
class AuditApiBoundaryTest {
    @LocalServerPort int port;

    @Test
    void disabledAuditCannotBeReadOrModifiedByLegacySession() {
        ApiClient client = TestAccount.register(port).client();
        client.header("X-Role", "OWNER").header("X-User-Role", "ADMIN");
        assertThat(client.get("/api/admin/audit?actorAccountId=1").status()).isIn(403, 404);
        assertThat(client.post("/api/admin/audit", Map.of("action", "ROLE_CHANGE")).status())
                .isIn(403, 404, 405);
        assertThat(client.put("/api/admin/audit/1", Map.of("outcome", "SUCCESS")).status())
                .isIn(403, 404, 405);
        assertThat(client.delete("/api/admin/audit/1").status()).isIn(403, 404, 405);
        assertThat(new ApiClient(port).get("/api/admin/audit").status()).isEqualTo(401);
    }
}
