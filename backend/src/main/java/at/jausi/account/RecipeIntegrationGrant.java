package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "recipe_integration_grant")
class RecipeIntegrationGrant {
    @Id private UUID id;

    @Column(name = "account_id", nullable = false)
    private Long accountId;

    @Column(name = "session_id", nullable = false, length = 255)
    private String sessionId;

    @Column(name = "token_hash", nullable = false, length = 64)
    private String tokenHash;

    @Column(nullable = false, length = 160)
    private String scopes;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    protected RecipeIntegrationGrant() {}

    RecipeIntegrationGrant(
            UUID id,
            long accountId,
            String sessionId,
            String tokenHash,
            List<String> scopes,
            Instant expiresAt) {
        this.id = id;
        this.accountId = accountId;
        this.sessionId = sessionId;
        this.tokenHash = tokenHash;
        this.scopes = String.join(",", scopes);
        this.expiresAt = expiresAt;
    }

    UUID id() {
        return id;
    }

    long owner() {
        return accountId;
    }

    String sessionId() {
        return sessionId;
    }

    List<String> scopes() {
        return List.of(scopes.split(","));
    }

    Instant expiresAt() {
        return expiresAt;
    }
}
