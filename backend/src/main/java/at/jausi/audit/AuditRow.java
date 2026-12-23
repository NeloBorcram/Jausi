package at.jausi.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Objects;
import org.hibernate.annotations.Generated;
import org.hibernate.annotations.Immutable;
import org.hibernate.generator.EventType;

/** Internal immutable persistence mapping; callers receive only the audit record. */
@Entity
@Immutable
@Table(name = "audit_event")
class AuditRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "actor_account_id", nullable = false, updatable = false)
    private long actorAccountId;

    @Column(name = "target_account_id", updatable = false)
    private Long targetAccountId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, columnDefinition = "text")
    private AuditAction action;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, columnDefinition = "text")
    private AuditOutcome outcome;

    @Generated(event = EventType.INSERT)
    @Column(name = "occurred_at", nullable = false, insertable = false, updatable = false)
    private Instant occurredAt;

    protected AuditRow() {}

    AuditRow(long actorAccountId, AuditAction action, Long targetAccountId, AuditOutcome outcome) {
        this.actorAccountId = actorAccountId;
        this.targetAccountId = targetAccountId;
        this.action = Objects.requireNonNull(action);
        this.outcome = Objects.requireNonNull(outcome);
    }

    AuditEvent toEvent() {
        return new AuditEvent(id, actorAccountId, targetAccountId, action, occurredAt, outcome);
    }
}
