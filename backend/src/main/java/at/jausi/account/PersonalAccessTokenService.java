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
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PersonalAccessTokenService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private final PersonalAccessTokenRepository tokens;
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final PersonalAccessTokenRolePolicy policy;
    private final AccountRepository accounts;
    private final AccountWriteLock lock;
    private final LinkedDeletionStore deletions;
    private final AdminActionLedgerRepository actions;
    private final ObjectProvider<KeycloakSessionClient> identity;
    private final Clock clock;
    private final String issuer;
    private final boolean enabled;

    PersonalAccessTokenService(
            PersonalAccessTokenRepository tokens,
            CurrentAccount current,
            CurrentRoles roles,
            PersonalAccessTokenRolePolicy policy,
            AccountRepository accounts,
            AccountWriteLock lock,
            LinkedDeletionStore deletions,
            AdminActionLedgerRepository actions,
            ObjectProvider<KeycloakSessionClient> identity,
            Clock clock,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${jausi.personal-access-tokens.enabled:auto}") String setting,
            @Value(
                            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
                    boolean strict) {
        this.tokens = tokens;
        this.current = current;
        this.roles = roles;
        this.policy = policy;
        this.accounts = accounts;
        this.lock = lock;
        this.deletions = deletions;
        this.actions = actions;
        this.identity = identity;
        this.clock = clock;
        this.issuer = issuer;
        this.enabled =
                strict
                        && ("https://auth-staging.jausi.at/realms/jausi".equals(issuer)
                                || "https://auth.jausi.at/realms/jausi".equals(issuer))
                        && ("auto".equals(setting) || "true".equals(setting));
    }

    public record Principal(long accountId) {}

    public record Authorization(long accountId, List<String> scopes) {}

    public record Summary(
            UUID id, String name, List<String> scopes, Instant createdAt, Instant expiresAt) {}

    public record Issued(
            UUID id,
            String name,
            List<String> scopes,
            Instant createdAt,
            Instant expiresAt,
            String token) {
        @Override
        public String toString() {
            return "Issued personal token " + id;
        }
    }

    public record Listing(List<String> scopes, List<Summary> tokens) {}

    private Account ownAccount() {
        if (!enabled || identity.getIfAvailable() == null) throw unavailable();
        Account account = current.get();
        if (!account.isLinked() || !issuer.equals(account.getOidcIssuer())) throw unavailable();
        return account;
    }

    void requireAdministrator() {
        ownAccount();
        roles.requireAny(AppRole.OWNER, AppRole.ADMIN);
    }

    @Transactional(readOnly = true)
    PersonalAccessTokenRolePolicy.View adminPolicy() {
        requireAdministrator();
        return policy.read();
    }

    @Transactional
    PersonalAccessTokenRolePolicy.View changePolicy(List<AppRole> desired, long revision) {
        requireAdministrator();
        var result = policy.change(desired, revision);
        requireAdministrator();
        return result;
    }

    private Set<AppRole> liveRoles(Account account) {
        var client = identity.getIfAvailable();
        if (client == null) throw unauthenticated();
        try {
            var user = client.directoryUser(account.getOidcSubject(), account.getEmail());
            if (!user.enabled()) throw unauthenticated();
            return user.roles();
        } catch (RuntimeException unavailable) {
            throw unauthenticated();
        }
    }

    private Set<AppRole> issuingRoles(Account account) {
        Set<AppRole> permitted = new HashSet<>(roles.roles());
        permitted.retainAll(liveRoles(account));
        permitted.retainAll(policy.allowed());
        return Set.copyOf(permitted);
    }

    @Transactional(readOnly = true)
    Listing list() {
        Account account = ownAccount();
        long owner = account.getId();
        return new Listing(
                issuingRoles(account).isEmpty() ? List.of() : PersonalAccessTokenPolicy.scopes(),
                tokens
                        .findByAccountIdAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtDesc(
                                owner, clock.instant())
                        .stream()
                        .map(PersonalAccessToken::summary)
                        .toList());
    }

    @Transactional
    Issued issue(String name, List<String> scopes, Integer validityHours) {
        Account account = ownAccount();
        long owner = account.getId();
        Set<AppRole> eligible = issuingRoles(account);
        if (eligible.isEmpty())
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "PAT issuance not permitted.", List.of());
        if (name == null
                || name.isBlank()
                || name.strip().length() > 80
                || name.chars().anyMatch(Character::isISOControl)
                || scopes == null
                || scopes.isEmpty()
                || scopes.size() > PersonalAccessTokenPolicy.scopes().size()
                || scopes.stream()
                        .anyMatch(scope ->
                                scope == null
                                        || !PersonalAccessTokenPolicy.scopes().contains(scope))
                || scopes.stream().distinct().count() != scopes.size()
                || validityHours == null
                || validityHours < 1
                || validityHours > 720) throw ApiException.validation("other", "INVALID");
        if (!lock.acquire(owner)) throw unauthenticated();
        Instant now = clock.instant();
        tokens.deleteByAccountIdAndExpiresAtBefore(owner, now.minus(90, ChronoUnit.DAYS));
        if (tokens.findByAccountIdAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtDesc(
                                owner, now)
                        .size()
                >= 10) throw ApiException.conflict("Too many active personal access tokens.");
        byte[] entropy = new byte[32];
        RANDOM.nextBytes(entropy);
        String secret = "jp_" + Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
        UUID id = UUID.randomUUID();
        List<String> granted = scopes.stream().sorted().toList();
        Instant expiry = now.plus(validityHours, ChronoUnit.HOURS);
        tokens.saveAndFlush(
                new PersonalAccessToken(
                        id, owner, name.strip(), digest(secret), granted, now, expiry, eligible));
        return new Issued(id, name.strip(), granted, now, expiry, secret);
    }

    @Transactional
    void revoke(UUID id) {
        long owner = ownAccount().getId();
        if (!lock.acquire(owner)) throw unauthenticated();
        tokens.findByIdAndAccountId(id, owner)
                .orElseThrow(PersonalAccessTokenService::unavailable)
                .revoke(clock.instant());
    }

    @Transactional(readOnly = true)
    public Authorization authenticate(String token) {
        if (!enabled || token == null || !token.matches("jp_[A-Za-z0-9_-]{43}"))
            throw unauthenticated();
        var grant =
                tokens.findByTokenHash(digest(token))
                        .filter(row -> row.active(clock.instant()))
                        .orElseThrow(PersonalAccessTokenService::unauthenticated);
        var account =
                accounts.findById(grant.owner())
                        .orElseThrow(PersonalAccessTokenService::unauthenticated);
        var client = identity.getIfAvailable();
        if (client == null
                || !account.isLinked()
                || !issuer.equals(account.getOidcIssuer())
                || deletions.isPending(account.getId())
                || !Boolean.FALSE.equals(actions.hasPendingAccessChange(account.getId())))
            throw unauthenticated();
        Set<AppRole> eligible = new HashSet<>(liveRoles(account));
        eligible.retainAll(policy.allowed());
        eligible.retainAll(grant.issuingRoles());
        if (eligible.isEmpty()) throw unauthenticated();
        List<String> scopes = grant.scopes();
        if (!PersonalAccessTokenPolicy.scopes().containsAll(scopes)) throw unauthenticated();
        return new Authorization(account.getId(), scopes);
    }

    static String digest(String token) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static AuthenticationCredentialsNotFoundException unauthenticated() {
        return new AuthenticationCredentialsNotFoundException("Invalid personal access token.");
    }

    private static ApiException unavailable() {
        return ApiException.notFound("Personal access tokens unavailable.");
    }
}
