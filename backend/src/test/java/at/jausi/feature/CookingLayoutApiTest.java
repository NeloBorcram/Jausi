package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentRoles;
import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** Global revisioned cooking layout is a protected staging setting, not a local preference. */
@ApiTest
@TestPropertySource(
        properties = {
            "jausi.features.controls.environment=STAGING",
            "jausi.features.controls.protected-staging=true",
            "jausi.admin.console.enabled=true"
        })
class CookingLayoutApiTest {
    @LocalServerPort int port;
    @MockitoBean CurrentRoles roles;

    private static final String ADMIN = "/api/admin/cooking-layout";
    private static final String READ = "/api/cooking-layout";

    @Test
    void authorizedRevisionedSettingIsGlobalAndAllThreeModesAreSelectable() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        var admin = TestAccount.register(port).client();
        var user = TestAccount.register(port).client();
        var initial = admin.get(ADMIN);
        assertThat(initial.status()).as(initial.toString()).isEqualTo(200);
        assertThat(initial.headers().firstValue("cache-control")).hasValue("no-store");
        var state = initial.json();
        assertThat(state.path("layout").asString()).isIn("ACCORDION", "TABS", "GUIDED");
        assertThat(state.path("revision").asLong(-1)).isNotNegative();
        long revision = state.path("revision").asLong();
        String selected = state.path("layout").asString();
        for (String layout : List.of("ACCORDION", "TABS", "GUIDED")) {
            if (selected.equals(layout)) continue;
            when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
            var changed = admin.put(ADMIN, Map.of("layout", layout, "revision", revision));
            assertThat(changed.status()).as(changed.toString()).isEqualTo(200);
            assertThat(changed.json().path("layout").asString()).isEqualTo(layout);
            assertThat(changed.json().path("revision").asLong()).isEqualTo(revision + 1);
            var stale = admin.put(ADMIN, Map.of("layout", selected, "revision", revision));
            assertThat(stale.status()).as(stale.toString()).isEqualTo(409);
            revision++;
            selected = layout;
            when(roles.roles()).thenReturn(Set.of(AppRole.USER));
            var read = user.get(READ);
            assertThat(read.status()).as(read.toString()).isEqualTo(200);
            assertThat(read.json()).isEqualTo(changed.json());
            assertThat(read.headers().firstValue("cache-control")).hasValue("no-store");
        }
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var ownerUpdate = admin.put(ADMIN, Map.of("layout", "ACCORDION", "revision", revision));
        assertThat(ownerUpdate.status()).as(ownerUpdate.toString()).isEqualTo(200);
        assertThat(ownerUpdate.json().path("layout").asString()).isEqualTo("ACCORDION");
        assertThat(admin.get(ADMIN).json()).isEqualTo(ownerUpdate.json());
    }

    @Test
    void deniesUnauthenticatedAndNonElevatedEvenWhenTheyAttemptDirectApiCalls() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        var client = TestAccount.register(port).client();
        assertThat(new ApiClient(port).get(READ).status()).isEqualTo(401);
        assertThat(new ApiClient(port).get(ADMIN).status()).isEqualTo(401);
        for (var effective :
                List.of(
                        Set.of(AppRole.USER),
                        Set.of(AppRole.USER, AppRole.MODERATOR),
                        Set.of(AppRole.USER, AppRole.DEV),
                        Set.of(AppRole.ADMIN),
                        Set.of(AppRole.OWNER))) {
            when(roles.roles()).thenReturn(effective);
            assertThat(client.get(ADMIN).status()).isEqualTo(403);
            assertThat(client.put(ADMIN, Map.of("layout", "GUIDED", "revision", 0)).status())
                    .isEqualTo(403);
        }
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        long revision = client.get(ADMIN).json().path("revision").asLong();
        assertThat(client.put(ADMIN, Map.of("layout", "UNKNOWN", "revision", revision)).status())
                .isEqualTo(400);
        assertThat(client.put(ADMIN, Map.of("layout", "TABS", "revision", "0")).status())
                .isEqualTo(400);
        assertThat(
                        client.send(
                                        "PUT",
                                        ADMIN,
                                        Map.of("layout", "TABS", "revision", revision),
                                        false)
                                .status())
                .isEqualTo(403);
        assertThat(client.get(ADMIN).json().path("revision").asLong()).isEqualTo(revision);
    }
}
