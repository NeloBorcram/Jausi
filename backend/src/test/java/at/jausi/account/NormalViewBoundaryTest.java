package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

@ApiTest
class NormalViewBoundaryTest {
    @LocalServerPort int port;

    @Test
    void endpointRequiresCurrentSessionAndCsrf() {
        var anonymous = new ApiClient(port);
        assertThat(anonymous.post("/api/auth/normal-view", Map.of("enabled", true)).status())
                .isEqualTo(401);
        var client = TestAccount.register(port).client();
        assertThat(
                        client.send("POST", "/api/auth/normal-view", Map.of("enabled", true), false)
                                .status())
                .isEqualTo(403);
    }

    @Test
    void ordinaryAccountCannotElevateItselfThroughRestoreRequest() {
        var client = TestAccount.register(port).client();
        assertThat(client.post("/api/auth/normal-view", Map.of("enabled", true)).status())
                .isEqualTo(204);
        assertThat(client.post("/api/auth/normal-view", Map.of("enabled", false)).status())
                .isEqualTo(403);
        var roles = client.get("/api/auth/permissions").json().path("roles");
        assertThat(roles).hasSize(1);
        assertThat(roles.get(0).asString("")).isEqualTo("USER");
    }
}
