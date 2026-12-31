package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "personal_access_token")
class PersonalAccessToken {
    @Id private UUID id;

    @Column(name = "account_id", nullable = false)
    private long accountId;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(name = "token_hash", nullable = false, length = 64)
    private String tokenHash;

    @Column(nullable = false, length = 512)
    private String scopes;

    @Column(name = "issuing_roles", nullable = false, length = 64)
    private String issuingRoles;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    protected PersonalAccessToken() {}

    PersonalAccessToken(
            UUID id,
            long accountId,
            String name,
            String hash,
            List<String> scopes,
            Instant createdAt,
            Instant expiresAt) {
        this(
                id,
                accountId,
                name,
                hash,
                scopes,
                createdAt,
                expiresAt,
                Set.of(AppRole.OWNER, AppRole.ADMIN));
    }

    PersonalAccessToken(
            UUID id,
            long accountId,
            String name,
            String hash,
            List<String> scopes,
            Instant createdAt,
            Instant expiresAt,
            Set<AppRole> issuingRoles) {
        this.id = id;
        this.accountId = accountId;
        this.name = name;
        this.tokenHash = hash;
        this.scopes = String.join(",", scopes);
        this.issuingRoles = PersonalAccessTokenRolePolicy.encode(issuingRoles);
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }

    UUID id() {
        return id;
    }

    long owner() {
        return accountId;
    }

    List<String> scopes() {
        return List.of(scopes.split(","));
    }

    Set<AppRole> issuingRoles() {
        return PersonalAccessTokenRolePolicy.decode(issuingRoles);
    }

    boolean active(Instant now) {
        return revokedAt == null && !createdAt.isAfter(now) && expiresAt.isAfter(now);
    }

    void revoke(Instant now) {
        if (revokedAt == null) revokedAt = now;
    }

    PersonalAccessTokenService.Summary summary() {
        return new PersonalAccessTokenService.Summary(id, name, scopes(), createdAt, expiresAt);
    }
}
