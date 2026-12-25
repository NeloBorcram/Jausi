package at.jausi.account;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "linked_account_deletion_event")
class LinkedDeletionEventRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "operation_id", nullable = false)
    UUID operation;

    @Column(name = "actor_id", nullable = false)
    Long actor;

    @Column(nullable = false)
    String phase;

    @Column(name = "occurred_at", nullable = false)
    Instant occurredAt;

    protected LinkedDeletionEventRow() {}

    LinkedDeletionEventRow(UUID operation, long actor, String phase) {
        this.operation = operation;
        this.actor = actor;
        this.phase = phase;
        occurredAt = Instant.now();
    }
}
