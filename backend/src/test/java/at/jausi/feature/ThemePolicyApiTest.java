package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import at.jausi.web.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.json.JsonMapper;

@ApiTest
class ThemePolicyApiTest {
    @LocalServerPort int port;

    @Test
    void policyIsPublicButAdministrationRequiresAuthenticationAndRole() {
        var guest = new ApiClient(port);
        var publicPolicy = guest.get("/api/theme-policy");
        assertThat(publicPolicy.status()).isEqualTo(200);
        assertThat(publicPolicy.headers().firstValue("Cache-Control")).contains("no-store");
        var expected =
                JsonMapper.builder()
                        .build()
                        .readTree("{\"theme\":null,\"mode\":\"DEFAULT\",\"revision\":0}");
        assertThat(publicPolicy.json()).isEqualTo(expected);
        assertThat(guest.get("/api/admin/theme-policy").status()).isEqualTo(401);
        String desired = "{\"theme\":\"dark\",\"mode\":\"ENFORCED\",\"revision\":0}";
        assertThat(guest.put("/api/admin/theme-policy", desired).status()).isEqualTo(401);

        var user = TestAccount.register(port).client();
        assertThat(user.get("/api/admin/theme-policy").status()).isEqualTo(403);
        assertThat(user.put("/api/admin/theme-policy", desired).status()).isEqualTo(403);
        assertThat(user.send("PUT", "/api/admin/theme-policy", desired, false).status())
                .isEqualTo(403);
        assertThat(user.get("/api/theme-policy").json()).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "[]",
                "{\"theme\":null,\"mode\":\"ENFORCED\",\"revision\":0}",
                "{\"theme\":\"invalid\",\"mode\":\"DEFAULT\",\"revision\":0}",
                "{\"theme\":\"dark\",\"mode\":\"CUSTOM\",\"revision\":0}",
                "{\"theme\":\"dark\",\"mode\":\"DEFAULT\",\"revision\":-1}",
                "{\"theme\":\"dark\",\"mode\":\"DEFAULT\",\"revision\":1.5}",
                "{\"theme\":\"dark\",\"mode\":\"DEFAULT\",\"revision\":0,\"actor\":1}"
            })
    void invalidOrActorBearingRequestsNeverReachTheService(String body) {
        var service = mock(ThemePolicyService.class);
        var controller = new ThemePolicyController(service);
        assertThatThrownBy(() ->
                        controller.change(JsonMapper.builder().build().readTree(body)))
                .isInstanceOf(ApiException.class);
        verifyNoInteractions(service);
    }
}
