package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/** Internal immutable mapping; the repository only exposes idempotent insertion and exact reads. */
@Entity
@Immutable
@Table(name = "backchannel_revocation")
class BackChannelRevocationRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, updatable = false, columnDefinition = "text")
    private String issuer;

    @Column(name = "client_id", nullable = false, updatable = false, columnDefinition = "text")
    private String clientId;

    @Column(name = "session_id", nullable = false, updatable = false, columnDefinition = "text")
    private String sessionId;

    @Column(updatable = false, columnDefinition = "text")
    private String subject;

    @Column(name = "token_id", nullable = false, updatable = false, columnDefinition = "text")
    private String tokenId;

    @Column(name = "expiry_second", nullable = false, updatable = false)
    private long expirySecond;

    @Column(name = "expiry_nano", nullable = false, updatable = false)
    private int expiryNano;

    @Column(name = "recorded_at", nullable = false, insertable = false, updatable = false)
    private Instant recordedAt;

    protected BackChannelRevocationRow() {}
}
