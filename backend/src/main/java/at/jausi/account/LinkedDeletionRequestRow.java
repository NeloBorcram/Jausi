package at.jausi.account;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "linked_account_deletion")
class LinkedDeletionRequestRow {
    @Id
    @Column(name = "account_id")
    Long accountId;

    @Column(name = "operation_id", nullable = false, unique = true)
    UUID operationId;

    @Column(nullable = false)
    boolean singleton = true;

    @Column(nullable = false, length = 512)
    String issuer;

    @Column(nullable = false, length = 255)
    String subject;

    @Column(name = "requested_at", nullable = false)
    Instant requestedAt;

    protected LinkedDeletionRequestRow() {}

    LinkedDeletionRequestRow(long id, String issuer, String subject) {
        accountId = id;
        operationId = UUID.randomUUID();
        this.issuer = issuer;
        this.subject = subject;
        requestedAt = Instant.now();
    }
}
