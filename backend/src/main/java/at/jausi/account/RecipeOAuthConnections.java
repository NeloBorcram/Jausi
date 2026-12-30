package at.jausi.account;

import at.jausi.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.LongPredicate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Persistent, explicitly opted-in personal grants. All rotations and revocations serialize per
 * account.
 */
@Service
class RecipeOAuthConnections {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_FAMILIES = 5;
    private static final int MAX_ROTATIONS = 4096;
    private final JdbcTemplate db;
    private final Clock clock;
    private final AccountRepository accounts;
    private final AccountWriteLock lock;
    private final IdentitySessionStatus identities;
    private final AdminActionLedgerRepository actions;
    private final LinkedDeletionStore deletions;
    private final CurrentAccount current;
    private final RecipeOAuthSettings settings;
    private final boolean strictIdentity;

    RecipeOAuthConnections(
            JdbcTemplate db,
            Clock clock,
            AccountRepository accounts,
            AccountWriteLock lock,
            IdentitySessionStatus identities,
            AdminActionLedgerRepository actions,
            LinkedDeletionStore deletions,
            CurrentAccount current,
            RecipeOAuthSettings settings,
            @Value(
                            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
                    boolean strictIdentity) {
        this.db = db;
        this.clock = clock;
        this.accounts = accounts;
        this.lock = lock;
        this.identities = identities;
        this.actions = actions;
        this.deletions = deletions;
        this.current = current;
        this.settings = settings;
        this.strictIdentity = strictIdentity;
    }

    record Tokens(String token, String refreshToken, List<String> scopes) {
        @Override
        public String toString() {
            return "Tokens[redacted]";
        }
    }

    record Summary(
            UUID id, String clientId, List<String> scopes, Instant expiresAt, Instant lastUsedAt) {}

    private record Family(
            UUID id,
            long owner,
            String client,
            String resource,
            String binding,
            List<String> scopes,
            Instant accessExpiry,
            Instant idleExpiry,
            Instant expires,
            Instant lastUsed,
            Instant revoked) {
        @Override
        public String toString() {
            return "Family[redacted]";
        }
    }

    private record Refresh(UUID family, long owner, Instant used) {}

    @Transactional
    Tokens create(Account account, List<String> scopes, LongPredicate eligible) {
        long owner = account.getId();
        if (!settings.refreshEnabled()
                || !lock.acquire(owner)
                || !validPersonalScopes(scopes)
                || !eligible.test(owner)
                || !active(account)) throw invalidGrant();
        Instant now = clock.instant();
        // Expired/revoked families and all their token hashes are no longer relevant after the
        // absolute lifetime. Bound retained replay history and per-account storage.
        db.update(
                "delete from recipe_oauth_connection where account_id = ? and expires_at <= ?",
                owner,
                time(now));
        Integer count =
                db.queryForObject(
                        "select count(*) from recipe_oauth_connection where account_id = ? and"
                                + " revoked_at is null and idle_expires_at > ? and expires_at > ?",
                        Integer.class,
                        owner,
                        time(now),
                        time(now));
        if (count == null || count >= MAX_FAMILIES)
            throw ApiException.conflict("Too many active OAuth connections.");
        // Remove inactive/revoked rows only after a new consent so a disabled family cannot revive.
        db.update(
                "delete from recipe_oauth_connection where account_id = ? and (revoked_at is not"
                        + " null or idle_expires_at <= ?)",
                owner,
                time(now));
        UUID id = UUID.randomUUID();
        String access = secret("jo_");
        String refresh = secret("jf_");
        Instant expires = now.plus(30, ChronoUnit.DAYS);
        Instant idle = now.plus(7, ChronoUnit.DAYS);
        db.update(
                """
                insert into recipe_oauth_connection
                (id,account_id,client_id,resource,credential_binding,scopes,access_hash,
                access_expires_at,idle_expires_at,expires_at,created_at,last_used_at)
                values (?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                id,
                owner,
                settings.clientId(),
                settings.resource(),
                binding(account),
                String.join(",", scopes),
                hash(access),
                time(now.plus(15, ChronoUnit.MINUTES)),
                time(idle),
                time(expires),
                time(now),
                time(now));
        db.update(
                "insert into recipe_oauth_refresh_token(token_hash,connection_id) values (?,?)",
                hash(refresh),
                id);
        return new Tokens(access, refresh, scopes);
    }

    @Transactional(noRollbackFor = RecipeOAuthAccess.OAuthFailure.class)
    Tokens rotate(String token, String requestedScope, LongPredicate eligible) {
        if (!settings.refreshEnabled() || token == null || !token.matches("jf_[A-Za-z0-9_-]{43}"))
            throw invalidGrant();
        String tokenHash = hash(token);
        Refresh candidate = refresh(tokenHash).orElseThrow(RecipeOAuthConnections::invalidGrant);
        if (!lock.acquire(candidate.owner())) throw invalidGrant();
        // Reload after taking the account lock; a competitor may have consumed this token.
        Refresh currentToken = refresh(tokenHash).orElseThrow(RecipeOAuthConnections::invalidGrant);
        Family family =
                family(currentToken.family()).orElseThrow(RecipeOAuthConnections::invalidGrant);
        Instant now = clock.instant();
        if (!matchesConfig(family)) throw invalidGrant();
        if (currentToken.used() != null) {
            revoke(family.id(), now);
            throw invalidGrant();
        }
        if (requestedScope != null && !sameScopes(requestedScope, family.scopes()))
            throw new RecipeOAuthAccess.OAuthFailure("invalid_scope");
        if (!usable(family, now, eligible)) {
            revoke(family.id(), now);
            throw invalidGrant();
        }
        Integer count =
                db.queryForObject(
                        "select count(*) from recipe_oauth_refresh_token where connection_id = ?",
                        Integer.class,
                        family.id());
        if (count == null || count >= MAX_ROTATIONS) {
            revoke(family.id(), now);
            throw invalidGrant();
        }
        String access = secret("jo_");
        String refresh = secret("jf_");
        Instant idle = now.plus(7, ChronoUnit.DAYS);
        if (idle.isAfter(family.expires())) idle = family.expires();
        // The unique partial index enforces one current refresh credential per family.
        if (db.update(
                        "update recipe_oauth_refresh_token set used_at = ? where token_hash = ? and"
                                + " used_at is null",
                        time(now),
                        tokenHash)
                != 1) throw new IllegalStateException("Refresh serialization failed.");
        db.update(
                "insert into recipe_oauth_refresh_token(token_hash,connection_id) values (?,?)",
                hash(refresh),
                family.id());
        db.update(
                """
                update recipe_oauth_connection set access_hash = ?, access_expires_at = ?,
                idle_expires_at = ?, last_used_at = ? where id = ?
                """,
                hash(access),
                time(now.plus(15, ChronoUnit.MINUTES)),
                time(idle),
                time(now),
                family.id());
        return new Tokens(access, refresh, family.scopes());
    }

    @Transactional(readOnly = true)
    Optional<RecipeIntegrationAccess.Authorization> authenticate(
            String token, LongPredicate eligible) {
        if (!settings.refreshEnabled()) return Optional.empty();
        Optional<Family> found =
                db
                        .query(
                                "select * from recipe_oauth_connection where access_hash = ?",
                                RecipeOAuthConnections::mapFamily,
                                hash(token))
                        .stream()
                        .findFirst();
        if (found.isEmpty()) return Optional.empty();
        Family family = found.get();
        Instant now = clock.instant();
        if (!family.accessExpiry().isAfter(now) || !usable(family, now, eligible))
            throw unauthenticated();
        return Optional.of(
                new RecipeIntegrationAccess.Authorization(
                        family.owner(),
                        family.scopes().stream()
                                .filter(s -> !RecipeOAuthSettings.OFFLINE.equals(s))
                                .toList()));
    }

    @Transactional(readOnly = true)
    List<Summary> list() {
        long owner = current.id();
        Instant now = clock.instant();
        List<Summary> result =
                db
                        .query(
                                """
                                select * from recipe_oauth_connection where account_id = ? and revoked_at is null
                                    and expires_at > ? and idle_expires_at > ? order by created_at desc
                                """,
                                RecipeOAuthConnections::mapFamily,
                                owner,
                                time(now),
                                time(now))
                        .stream()
                        .map(f ->
                                new Summary(
                                        f.id(),
                                        f.client(),
                                        f.scopes(),
                                        f.expires().isBefore(f.idleExpiry())
                                                ? f.expires()
                                                : f.idleExpiry(),
                                        f.lastUsed()))
                        .toList();
        if (!settings.refreshEnabled() && result.isEmpty())
            throw ApiException.notFound("Recipe OAuth unavailable.");
        return result;
    }

    @Transactional
    void disconnect(UUID id) {
        long owner = current.id();
        if (!lock.acquire(owner)) throw unauthenticated();
        if (db.update(
                        "update recipe_oauth_connection set revoked_at = coalesce(revoked_at, ?)"
                                + " where id = ? and account_id = ?",
                        time(clock.instant()),
                        id,
                        owner)
                != 1) throw ApiException.notFound("Connection unavailable.");
    }

    @Transactional
    void revokeToken(String token) {
        if (token == null || !token.matches("j[of]_[A-Za-z0-9_-]{43}")) return;
        String tokenHash = hash(token);
        Optional<Family> candidate =
                token.startsWith("jf_")
                        ? refresh(tokenHash).flatMap(r -> family(r.family()))
                        : db
                                .query(
                                        "select * from recipe_oauth_connection where access_hash ="
                                                + " ?",
                                        RecipeOAuthConnections::mapFamily,
                                        tokenHash)
                                .stream()
                                .findFirst();
        if (candidate.isEmpty() || !lock.acquire(candidate.get().owner())) return;
        Family found = family(candidate.get().id()).orElse(null);
        if (found != null && matchesConfig(found)) revoke(found.id(), clock.instant());
    }

    private Optional<Refresh> refresh(String hash) {
        return db
                .query(
                        """
                        select t.connection_id, c.account_id, t.used_at
                        from recipe_oauth_refresh_token t join recipe_oauth_connection c on t.connection_id = c.id
                        where t.token_hash = ?
                        """,
                        (rs, row) ->
                                new Refresh(
                                        rs.getObject("connection_id", UUID.class),
                                        rs.getLong("account_id"),
                                        instant(rs, "used_at")),
                        hash)
                .stream()
                .findFirst();
    }

    private Optional<Family> family(UUID id) {
        return db
                .query(
                        "select * from recipe_oauth_connection where id = ?",
                        RecipeOAuthConnections::mapFamily,
                        id)
                .stream()
                .findFirst();
    }

    private void revoke(UUID id, Instant now) {
        db.update(
                "update recipe_oauth_connection set revoked_at = coalesce(revoked_at, ?) where id ="
                        + " ?",
                time(now),
                id);
    }

    private boolean matchesConfig(Family family) {
        return settings.clientId().equals(family.client())
                && settings.resource().equals(family.resource());
    }

    private boolean usable(Family family, Instant now, LongPredicate eligible) {
        if (family.revoked() != null
                || !family.idleExpiry().isAfter(now)
                || !family.expires().isAfter(now)
                || !matchesConfig(family)
                || !eligible.test(family.owner())
                || !validPersonalScopes(family.scopes())) return false;
        return accounts.findById(family.owner())
                .filter(account -> family.binding().equals(binding(account)) && active(account))
                .isPresent();
    }

    private boolean active(Account account) {
        try {
            if (deletions.isPending(account.getId())
                    || !Boolean.FALSE.equals(actions.hasPendingAccessChange(account.getId())))
                return false;
            return !account.isLinked()
                    ? account.getPasswordHash() != null
                    : strictIdentity && identities.isAccountEnabled(account);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    private static boolean validPersonalScopes(List<String> scopes) {
        return scopes.contains(RecipeOAuthSettings.OFFLINE)
                && scopes.size() > 1
                && scopes.stream().distinct().count() == scopes.size()
                && scopes.stream()
                        .allMatch(s ->
                                List.of(
                                                RecipeOAuthSettings.OFFLINE,
                                                RecipeIntegrationAccess.INGREDIENTS,
                                                RecipeIntegrationAccess.READ,
                                                RecipeIntegrationAccess.WRITE)
                                        .contains(s));
    }

    private static boolean sameScopes(String requested, List<String> scopes) {
        List<String> list = List.of(requested.split(" ", -1));
        return list.size() == scopes.size() && list.containsAll(scopes);
    }

    private static Family mapFamily(ResultSet rs, int row) throws SQLException {
        return new Family(
                rs.getObject("id", UUID.class),
                rs.getLong("account_id"),
                rs.getString("client_id"),
                rs.getString("resource"),
                rs.getString("credential_binding"),
                List.of(rs.getString("scopes").split(",")),
                instant(rs, "access_expires_at"),
                instant(rs, "idle_expires_at"),
                instant(rs, "expires_at"),
                instant(rs, "last_used_at"),
                instant(rs, "revoked_at"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime result = rs.getObject(column, OffsetDateTime.class);
        return result == null ? null : result.toInstant();
    }

    private static OffsetDateTime time(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    private static String binding(Account account) {
        return hash(
                account.isLinked()
                        ? "oidc\n" + account.getOidcIssuer() + "\n" + account.getOidcSubject()
                        : "local\n" + account.getPasswordHash());
    }

    private static String secret(String prefix) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return prefix + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String value) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static RecipeOAuthAccess.OAuthFailure invalidGrant() {
        return new RecipeOAuthAccess.OAuthFailure("invalid_grant");
    }

    private static AuthenticationCredentialsNotFoundException unauthenticated() {
        return new AuthenticationCredentialsNotFoundException("Invalid integration grant.");
    }
}
