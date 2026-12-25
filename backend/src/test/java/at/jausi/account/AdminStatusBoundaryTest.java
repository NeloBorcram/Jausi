package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

@ApiTest
class AdminStatusBoundaryTest {
    @LocalServerPort int port;

    @Test
    void statusRouteRequiresAuthenticationCsrfAndSeparateActivation() {
        String path = "/api/admin/users/8/status";
        assertThat(new ApiClient(port).post(path, Map.of("enabled", false)).status())
                .isEqualTo(401);
        var client = TestAccount.register(port).client();
        assertThat(client.send("POST", path, Map.of("enabled", false), false).status())
                .isEqualTo(403);
        assertThat(client.post(path, Map.of("enabled", false)).status()).isEqualTo(403);
        assertThat(client.get("/api/auth/permissions").json().path("adminActions").asBoolean())
                .isFalse();
    }
}
