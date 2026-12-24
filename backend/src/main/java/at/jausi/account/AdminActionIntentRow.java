package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

/** Internal immutable mapping of the durable administrative intent event. */
@Entity
@Immutable
@Table(name = "admin_action_intent")
class AdminActionIntentRow {
    @Id
    @Column(name = "operation_id", updatable = false)
    private UUID operationId;

    @Column(name = "actor_account_id", nullable = false, updatable = false)
    private long actorAccountId;

    @Column(name = "target_account_id", nullable = false, updatable = false)
    private long targetAccountId;

    @Column(nullable = false, updatable = false, columnDefinition = "text")
    private String action;

    @Column(name = "target_role", updatable = false, columnDefinition = "text")
    private String targetRole;

    @Column(
            name = "target_binding_digest",
            nullable = false,
            updatable = false,
            columnDefinition = "text")
    private String targetBindingDigest;

    @Column(name = "occurred_at", nullable = false, insertable = false, updatable = false)
    private Instant occurredAt;

    protected AdminActionIntentRow() {}
}
