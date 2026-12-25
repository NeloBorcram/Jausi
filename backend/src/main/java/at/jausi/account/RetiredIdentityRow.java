package at.jausi.account;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "retired_identity")
class RetiredIdentityRow {
    @Id
    @Column(name = "binding_digest", columnDefinition = "bytea")
    byte[] digest;

    @Column(name = "requested_at", nullable = false)
    Instant requestedAt;

    @Column(name = "completed_at")
    Instant completedAt;

    protected RetiredIdentityRow() {}

    RetiredIdentityRow(byte[] digest) {
        this.digest = digest.clone();
        requestedAt = Instant.now();
    }
}
