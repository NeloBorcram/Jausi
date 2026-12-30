package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Hash retained after consumption for the lifetime of the family, so replay can revoke it. */
@Entity
@Table(name = "recipe_oauth_refresh_token")
class RecipeOAuthRefreshToken {
    @Id
    @Column(name = "token_hash", length = 64)
    private String tokenHash;

    @Column(name = "connection_id", nullable = false)
    private UUID connectionId;

    @Column(name = "used_at")
    private Instant usedAt;

    protected RecipeOAuthRefreshToken() {}

    RecipeOAuthRefreshToken(String tokenHash, UUID connectionId) {
        this.tokenHash = tokenHash;
        this.connectionId = connectionId;
    }

    UUID family() {
        return connectionId;
    }

    Instant used() {
        return usedAt;
    }

    void consume(Instant now) {
        if (usedAt != null) throw new IllegalStateException("Refresh serialization failed.");
        usedAt = now;
    }

    @Override
    public String toString() {
        return "RecipeOAuthRefreshToken[redacted]";
    }
}
