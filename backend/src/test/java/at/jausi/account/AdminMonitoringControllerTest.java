package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.web.ApiException;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.json.JsonMapper;

class AdminMonitoringControllerTest {
    @TempDir Path temp;

    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-29T12:00:00Z"), ZoneOffset.UTC);

    private AdminMonitoringController controller(boolean enabled) {
        doCallRealMethod()
                .when(roles)
                .requireAny(org.mockito.ArgumentMatchers.any(AppRole[].class));
        return new AdminMonitoringController(
                roles,
                JsonMapper.builder().build(),
                clock,
                enabled,
                temp.resolve("status.json").toString());
    }

    @Test
    void rejectsUnprivilegedRolesAndDisabledMonitoring() {
        for (var role : Set.of(AppRole.USER, AppRole.DEV, AppRole.MODERATOR)) {
            when(roles.roles()).thenReturn(Set.of(role));
            assertThat(
                            assertThrows(ApiException.class, () -> controller(true).status())
                                    .toResponse()
                                    .getStatusCode())
                    .isEqualTo(HttpStatus.FORBIDDEN);
        }
        when(roles.roles()).thenReturn(Set.of(AppRole.OWNER));
        assertThrows(ApiException.class, () -> controller(false).status());
    }

    @Test
    void ownerAndAdminReceivePrivateRuntimeMetricsWithoutInventingHostData() {
        for (var role : Set.of(AppRole.OWNER, AppRole.ADMIN)) {
            when(roles.roles()).thenReturn(Set.of(role));
            var response = controller(true).status();
            assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
            var snapshot = response.getBody();
            assertThat(snapshot).isNotNull();
            assertThat(snapshot.uptimeSeconds()).isNotNegative();
            assertThat(snapshot.heapUsedBytes()).isNotNegative();
            assertThat(snapshot.host()).isNull();
        }
    }

    @Test
    void acceptsFreshHostSnapshotButRejectsStaleOrMalformedData() throws Exception {
        when(roles.roles()).thenReturn(Set.of(AppRole.OWNER));
        Path file = temp.resolve("status.json");
        var fresh =
                """
                {"checkedAt":"2026-12-29T11:59:30Z","cpuPercent":12.5,"memoryUsedBytes":1024,
                "memoryTotalBytes":4096,"diskUsedBytes":2048,"diskTotalBytes":8192,
                "services":[{"id":"PROD_APP","state":"RUNNING"}],"backups":[]}
                """;
        java.nio.file.Files.writeString(file, fresh);
        assertThat(controller(true).status().getBody().host().services()).hasSize(1);
        java.nio.file.Files.writeString(
                file, fresh.replace("2026-12-29T11:59:30Z", "2026-12-29T11:00:00Z"));
        assertThat(controller(true).status().getBody().host()).isNull();
        java.nio.file.Files.writeString(file, fresh.replace("PROD_APP", "private-host-name"));
        assertThat(controller(true).status().getBody().host()).isNull();
    }
}
