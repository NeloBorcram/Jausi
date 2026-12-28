package at.jausi.shopping;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "shopping_list")
class ShoppingListRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false, updatable = false)
    private long accountId;

    @Column(nullable = false)
    private String name;

    @Column(name = "guest_token_hash", length = 64)
    private String guestTokenHash;

    @Column(name = "guest_expires_at")
    private Instant guestExpiresAt;

    @Column(nullable = false)
    private boolean archived;

    @Column(name = "keep_active", nullable = false)
    private boolean keepActive;

    boolean keepActive() {
        return keepActive;
    }

    void keepActive(boolean value) {
        keepActive = value;
    }

    boolean archived() {
        return archived;
    }

    void archive() {
        archived = true;
        revokeGuest();
    }

    protected ShoppingListRow() {}

    ShoppingListRow(long accountId, String name) {
        this.accountId = accountId;
        this.name = name;
    }

    Long id() {
        return id;
    }

    long accountId() {
        return accountId;
    }

    Instant guestExpiresAt() {
        return guestExpiresAt;
    }

    boolean guestLinkActive(Instant now) {
        return guestTokenHash != null && guestExpiresAt != null && guestExpiresAt.isAfter(now);
    }

    void grantGuest(String hash, Instant expiresAt) {
        guestTokenHash = hash;
        guestExpiresAt = expiresAt;
    }

    void revokeGuest() {
        guestTokenHash = null;
        guestExpiresAt = null;
    }

    String name() {
        return name;
    }

    void rename(String name) {
        this.name = name;
    }
}
