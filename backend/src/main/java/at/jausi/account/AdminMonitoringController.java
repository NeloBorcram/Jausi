package at.jausi.account;

import at.jausi.web.ApiException;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** Read-only, live-role-protected monitoring. Never invokes host commands or accepts a path. */
@RestController
class AdminMonitoringController {
    private static final Set<String> SERVICES =
            Set.of(
                    "PROD_APP",
                    "PROD_DB",
                    "STAGE_APP",
                    "STAGE_DB",
                    "CADDY",
                    "PROD_IDENTITY",
                    "PROD_ID_DB",
                    "STAGE_IDENTITY",
                    "STAGE_ID_DB");
    private static final Set<String> STATES =
            Set.of("HEALTHY", "UNHEALTHY", "RUNNING", "STOPPED", "UNKNOWN");
    private static final Set<String> BACKUPS =
            Set.of("PROD_APP", "STAGE_APP", "PROD_IDENTITY", "STAGE_IDENTITY");

    private final CurrentRoles roles;
    private final JsonMapper json;
    private final Clock clock;
    private final boolean enabled;
    private final Path snapshot;

    AdminMonitoringController(
            CurrentRoles roles,
            JsonMapper json,
            Clock clock,
            @Value("${jausi.monitoring.enabled:true}") boolean enabled,
            @Value("${jausi.monitoring.snapshot:/run/jausi-monitor/status.json}") String snapshot) {
        this.roles = roles;
        this.json = json;
        this.clock = clock;
        this.enabled = enabled;
        this.snapshot = Path.of(snapshot);
    }

    @GetMapping("/api/admin/monitoring")
    ResponseEntity<Snapshot> status() {
        if (!enabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
        }
        roles.requireAny(AppRole.OWNER, AppRole.ADMIN);
        var heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        var result =
                new Snapshot(
                        ManagementFactory.getRuntimeMXBean().getUptime() / 1000,
                        heap.getUsed(),
                        heap.getMax() < 0 ? heap.getCommitted() : heap.getMax(),
                        readHost());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    private Host readHost() {
        try {
            if (Files.size(snapshot) > 32768) return null;
            var data = json.readValue(Files.readAllBytes(snapshot), Host.class);
            var stamp = Instant.parse(data.checkedAt());
            var now = clock.instant();
            if (stamp.isAfter(now.plusSeconds(5))
                    || stamp.isBefore(now.minusSeconds(180))
                    || !Double.isFinite(data.cpuPercent())
                    || data.cpuPercent() < 0
                    || data.cpuPercent() > 100
                    || !bounded(data.memoryUsedBytes(), data.memoryTotalBytes())
                    || !bounded(data.diskUsedBytes(), data.diskTotalBytes())
                    || data.services() == null
                    || data.services().size() > SERVICES.size()
                    || data.backups() == null
                    || data.backups().size() > BACKUPS.size()) return null;
            for (var service : data.services()) {
                if (!SERVICES.contains(service.id()) || !STATES.contains(service.state()))
                    return null;
            }
            for (var backup : data.backups()) {
                if (!BACKUPS.contains(backup.id())) return null;
                if (backup.lastVerifiedAt() != null
                        && Instant.parse(backup.lastVerifiedAt()).isAfter(now.plusSeconds(5)))
                    return null;
            }
            return data;
        } catch (IOException | RuntimeException unavailable) {
            return null;
        }
    }

    private static boolean bounded(long used, long total) {
        return total > 0 && used >= 0 && used <= total;
    }

    record Snapshot(
            long uptimeSeconds,
            long heapUsedBytes,
            long heapMaxBytes,
            @JsonInclude(JsonInclude.Include.NON_NULL) Host host) {}

    record Host(
            String checkedAt,
            double cpuPercent,
            long memoryUsedBytes,
            long memoryTotalBytes,
            long diskUsedBytes,
            long diskTotalBytes,
            List<Service> services,
            List<Backup> backups) {}

    record Service(String id, String state) {}

    record Backup(String id, @JsonInclude(JsonInclude.Include.NON_NULL) String lastVerifiedAt) {}
}
