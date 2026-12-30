package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Persistent family of one rotating personal OAuth connection. Stores only credential hashes. */
@Entity
@Table(name = "recipe_oauth_connection")
class RecipeOAuthConnection {
    @Id private UUID id;

    @Column(name = "account_id", nullable = false)
    private Long accountId;

    @Column(name = "client_id", nullable = false, length = 128)
    private String clientId;

    @Column(nullable = false, length = 512)
    private String resource;

    @Column(name = "credential_binding", nullable = false, length = 64)
    private String credentialBinding;

    @Column(nullable = false, length = 160)
    private String scopes;

    @Column(name = "access_hash", nullable = false, unique = true, length = 64)
    private String accessHash;

    @Column(name = "access_expires_at", nullable = false)
    private Instant accessExpiresAt;

    @Column(name = "idle_expires_at", nullable = false)
    private Instant idleExpiresAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "last_used_at", nullable = false)
    private Instant lastUsedAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    protected RecipeOAuthConnection() {}

    RecipeOAuthConnection(
            UUID id,
            long owner,
            String clientId,
            String resource,
            String credentialBinding,
            List<String> scopes,
            String accessHash,
            Instant accessExpiresAt,
            Instant idleExpiresAt,
            Instant expiresAt,
            Instant now) {
        this.id = id;
        this.accountId = owner;
        this.clientId = clientId;
        this.resource = resource;
        this.credentialBinding = credentialBinding;
        this.scopes = String.join(",", scopes);
        this.accessHash = accessHash;
        this.accessExpiresAt = accessExpiresAt;
        this.idleExpiresAt = idleExpiresAt;
        this.expiresAt = expiresAt;
        this.createdAt = now;
        this.lastUsedAt = now;
    }

    UUID id() {
        return id;
    }

    long owner() {
        return accountId;
    }

    String client() {
        return clientId;
    }

    String resource() {
        return resource;
    }

    String binding() {
        return credentialBinding;
    }

    List<String> scopes() {
        return List.of(scopes.split(","));
    }

    Instant accessExpiry() {
        return accessExpiresAt;
    }

    Instant idleExpiry() {
        return idleExpiresAt;
    }

    Instant expires() {
        return expiresAt;
    }

    Instant lastUsed() {
        return lastUsedAt;
    }

    Instant revoked() {
        return revokedAt;
    }

    void rotate(String hash, Instant accessExpiry, Instant idleExpiry, Instant now) {
        accessHash = hash;
        accessExpiresAt = accessExpiry;
        idleExpiresAt = idleExpiry;
        lastUsedAt = now;
    }

    void revoke(Instant now) {
        if (revokedAt == null) revokedAt = now;
    }

    @Override
    public String toString() {
        return "RecipeOAuthConnection[redacted]";
    }
}
