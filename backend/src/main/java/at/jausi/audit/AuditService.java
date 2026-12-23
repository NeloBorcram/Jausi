package at.jausi.audit;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Internal audit storage; no HTTP access or automatic writes until the authorization gate. */
@Service
public class AuditService {
    private final AuditRepository repository;

    public AuditService(AuditRepository repository) {
        this.repository = repository;
    }

    /** Joins the caller's transaction so a failed required append aborts the mutation. */
    @Transactional
    public void append(
            long actorId, AuditAction action, Long targetAccountId, AuditOutcome outcome) {
        repository.save(new AuditRow(actorId, action, targetAccountId, outcome));
    }

    @Transactional(readOnly = true)
    public List<AuditEvent> recentFor(long actorId) {
        return repository.findTop100ByActorAccountIdOrderByIdDesc(actorId).stream()
                .map(AuditRow::toEvent)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<AuditEvent> recentAll() {
        return repository.findTop100ByOrderByIdDesc().stream().map(AuditRow::toEvent).toList();
    }
}
