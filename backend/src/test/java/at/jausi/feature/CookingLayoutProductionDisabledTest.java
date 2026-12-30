package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentRoles;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@ApiTest
@TestPropertySource(
        properties = {
            "jausi.features.controls.environment=PRODUCTION",
            "jausi.features.controls.protected-staging=true",
            "jausi.admin.console.enabled=true"
        })
class CookingLayoutProductionDisabledTest {
    @LocalServerPort int port;
    @MockitoBean CurrentRoles roles;

    @Test
    void evenOwnerCannotReadOrChangeLayoutOutsideProtectedStaging() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var client = TestAccount.register(port).client();
        assertThat(client.get("/api/cooking-layout").status()).isEqualTo(404);
        assertThat(client.get("/api/admin/cooking-layout").status()).isEqualTo(404);
        assertThat(
                        client.put(
                                        "/api/admin/cooking-layout",
                                        Map.of("layout", "TABS", "revision", 0))
                                .status())
                .isEqualTo(404);
    }
}
