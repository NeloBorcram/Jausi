package at.jausi.account;

import at.jausi.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.LongPredicate;
import org.springframework.beans.factory.annotation.Value;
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
    private final RecipeOAuthConnectionRepository families;
    private final RecipeOAuthRefreshTokenRepository refreshTokens;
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
            RecipeOAuthConnectionRepository families,
            RecipeOAuthRefreshTokenRepository refreshTokens,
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
        this.families = families;
        this.refreshTokens = refreshTokens;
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

    @Transactional
    Tokens create(Account account, List<String> scopes, LongPredicate eligible) {
        long owner = account.getId();
        if (!settings.refreshEnabled()
                || !lock.acquire(owner)
                || !validPersonalScopes(scopes)
                || !eligible.test(owner)
                || !active(account)) throw invalidGrant();
        Instant now = clock.instant();
        // A new explicit consent permits pruning inactive families and their cascading hash
        // history. Quotas and mutations share the existing account write lock.
        families.pruneInactive(owner, now);
        if (families.active(owner, now).size() >= MAX_FAMILIES)
            throw ApiException.conflict("Too many active OAuth connections.");
        UUID id = UUID.randomUUID();
        String access = secret("jo_");
        String refresh = secret("jf_");
        Instant expires = now.plus(30, ChronoUnit.DAYS);
        Instant idle = now.plus(7, ChronoUnit.DAYS);
        families.saveAndFlush(
                new RecipeOAuthConnection(
                        id,
                        owner,
                        settings.clientId(),
                        settings.resource(),
                        binding(account),
                        scopes,
                        hash(access),
                        now.plus(15, ChronoUnit.MINUTES),
                        idle,
                        expires,
                        now));
        refreshTokens.saveAndFlush(new RecipeOAuthRefreshToken(hash(refresh), id));
        return new Tokens(access, refresh, scopes);
    }

    @Transactional(noRollbackFor = RecipeOAuthAccess.OAuthFailure.class)
    Tokens rotate(String token, String requestedScope, LongPredicate eligible) {
        if (!settings.refreshEnabled() || token == null || !token.matches("jf_[A-Za-z0-9_-]{43}"))
            throw invalidGrant();
        String tokenHash = hash(token);
        // Read only a scalar projection before locking. Loading a managed entity here would
        // allow a stale first-level-cache snapshot to miss a concurrent consumption.
        var candidate =
                families.refreshCandidate(tokenHash)
                        .orElseThrow(RecipeOAuthConnections::invalidGrant);
        if (!lock.acquire(candidate.getOwner())) throw invalidGrant();
        var currentToken =
                refreshTokens.findById(tokenHash).orElseThrow(RecipeOAuthConnections::invalidGrant);
        var family =
                families.findById(currentToken.family())
                        .orElseThrow(RecipeOAuthConnections::invalidGrant);
        Instant now = clock.instant();
        if (!matchesConfig(family)) throw invalidGrant();
        if (currentToken.used() != null) {
            family.revoke(now);
            throw invalidGrant();
        }
        if (requestedScope != null && !sameScopes(requestedScope, family.scopes()))
            throw new RecipeOAuthAccess.OAuthFailure("invalid_scope");
        if (!usable(family, now, eligible)) {
            family.revoke(now);
            throw invalidGrant();
        }
        if (refreshTokens.countByConnectionId(family.id()) >= MAX_ROTATIONS) {
            family.revoke(now);
            throw invalidGrant();
        }
        String access = secret("jo_");
        String refresh = secret("jf_");
        Instant idle = now.plus(7, ChronoUnit.DAYS);
        if (idle.isAfter(family.expires())) idle = family.expires();
        // Flush the consumed hash before insertion: the database allows one unused hash
        // per family, and Hibernate otherwise orders inserts before updates.
        currentToken.consume(now);
        refreshTokens.flush();
        refreshTokens.saveAndFlush(new RecipeOAuthRefreshToken(hash(refresh), family.id()));
        family.rotate(hash(access), now.plus(15, ChronoUnit.MINUTES), idle, now);
        return new Tokens(access, refresh, family.scopes());
    }

    @Transactional(readOnly = true)
    Optional<RecipeIntegrationAccess.Authorization> authenticate(
            String token, LongPredicate eligible) {
        if (!settings.refreshEnabled()) return Optional.empty();
        var found = families.findByAccessHash(hash(token));
        if (found.isEmpty()) return Optional.empty();
        var family = found.get();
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
                families.active(owner, now).stream()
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
        var family =
                families.findByIdAndAccountId(id, owner)
                        .orElseThrow(() -> ApiException.notFound("Connection unavailable."));
        family.revoke(clock.instant());
    }

    @Transactional
    void revokeToken(String token) {
        if (token == null || !token.matches("j[of]_[A-Za-z0-9_-]{43}")) return;
        String tokenHash = hash(token);
        var candidate =
                token.startsWith("jf_")
                        ? families.refreshCandidate(tokenHash)
                        : families.accessCandidate(tokenHash);
        if (candidate.isEmpty() || !lock.acquire(candidate.get().getOwner())) return;
        var found = families.findById(candidate.get().getId()).orElse(null);
        if (found != null && matchesConfig(found)) found.revoke(clock.instant());
    }

    private boolean matchesConfig(RecipeOAuthConnection family) {
        return settings.clientId().equals(family.client())
                && settings.resource().equals(family.resource());
    }

    private boolean usable(RecipeOAuthConnection family, Instant now, LongPredicate eligible) {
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
