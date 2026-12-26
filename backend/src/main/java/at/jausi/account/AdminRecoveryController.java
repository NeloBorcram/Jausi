package at.jausi.account;

import at.jausi.audit.AuditAction;
import at.jausi.audit.AuditOutcome;
import at.jausi.audit.AuditService;
import at.jausi.web.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** Read-only snapshots and a separately approved exact deletion retry; no slot reset. */
@RestController
class AdminRecoveryController {
    private final CurrentRoles roles;
    private final CurrentAccount current;
    private final AuditService audit;
    private final PendingAdminOperationReader reader;
    private final LinkedDeletionStore store;
    private final LinkedDeletionEventRepository events;
    private final LinkedDeletionConfiguration.Runtime deletion;
    private final boolean enabled;
    private final boolean retryEnabled;

    AdminRecoveryController(
            CurrentRoles roles,
            CurrentAccount current,
            AuditService audit,
            AdminActionLedgerRepository ledger,
            LinkedDeletionStore store,
            LinkedDeletionEventRepository events,
            LinkedDeletionConfiguration.Runtime deletion,
            @Value(
                            "#{${jausi.experience.full:false} or (${jausi.admin.console.enabled:false} and ${jausi.admin.users.enabled:false} and ${jausi.admin.audit.enabled:false} and ${jausi.admin.operations.enabled:false})}")
                    boolean enabled,
            @Value("${jausi.identity.deletion.recovery-approved:false}") boolean retryEnabled) {
        this.roles = roles;
        this.current = current;
        this.audit = audit;
        this.reader = new PendingAdminOperationReader(ledger);
        this.store = store;
        this.events = events;
        this.deletion = deletion;
        this.enabled = enabled;
        this.retryEnabled = retryEnabled;
    }

    private void authorize() {
        if (!enabled) throw denied();
        roles.requireAny(AppRole.OWNER);
    }

    @GetMapping("/api/admin/operations")
    ResponseEntity<Snapshot> snapshot() {
        authorize();
        try {
            var pending = reader.read().stream().toList();
            var deletions = store.pending().stream().map(PendingDeletion::from).toList();
            var history =
                    events.findTop100ByOrderByIdDesc().stream()
                            .map(e ->
                                    new DeletionEvent(e.operation, e.actor, e.phase, e.occurredAt))
                            .toList();
            audit.append(current.id(), AuditAction.AUDIT_READ, null, AuditOutcome.SUCCESS);
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .body(
                            new Snapshot(
                                    pending,
                                    deletions,
                                    history,
                                    retryEnabled && deletion.enabled()));
        } catch (RuntimeException unavailable) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "INTERNAL",
                    "Operations unavailable.",
                    List.of());
        }
    }

    @PostMapping("/api/admin/operations/deletions/{operationId}/retry")
    ResponseEntity<Outcome> retry(
            @PathVariable UUID operationId, @RequestBody Map<String, Object> body) {
        authorize();
        if (!retryEnabled || !deletion.enabled()) throw denied();
        if (operationId == null
                || body == null
                || body.size() != 1
                || !Boolean.TRUE.equals(body.get("confirmed")))
            throw ApiException.validation("confirmed", "INVALID");
        final LinkedAccountDeletion.Result result;
        try {
            result = deletion.service().retry(operationId, current.id());
        } catch (RuntimeException unknown) {
            return outcome(false);
        }
        return outcome(result == LinkedAccountDeletion.Result.COMPLETE);
    }

    private static ResponseEntity<Outcome> outcome(boolean complete) {
        return ResponseEntity.status(complete ? 200 : 202)
                .cacheControl(CacheControl.noStore())
                .body(new Outcome(complete ? "COMPLETE" : "PENDING"));
    }

    private static ApiException denied() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }

    record Snapshot(
            List<PendingAdminOperationReader.Pending> administrative,
            List<PendingDeletion> deletions,
            List<DeletionEvent> deletionEvents,
            boolean canRetryDeletion) {}

    record DeletionEvent(UUID operationId, long actorId, String phase, Instant occurredAt) {}

    record Outcome(String outcome) {}
}
