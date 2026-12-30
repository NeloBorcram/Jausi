package at.jausi.account;

import at.jausi.web.ApiException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
import java.util.Set;
import java.util.UUID;

@Service
public class RecipeIntegrationAccess {
    public static final String INGREDIENTS = "ingredients:read";
    public static final String READ = "recipes:read";
    public static final String WRITE = "recipes:write";
    public static final String PROPOSE = "catalog:drafts:write";
    private static final Set<String> SCOPES = Set.of(INGREDIENTS, READ, WRITE, PROPOSE);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RecipeIntegrationGrantRepository grants;
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final AccountWriteLock lock;
    private final FindByIndexNameSessionRepository<? extends Session> sessions;
    private final Clock clock;
    private final boolean enabled;
    private final boolean allowAll;
    private final String allowed;
    private final boolean catalogEnabled;
    private final String editors;
    private final boolean strictIdentity;
    private final RecipeOAuthSettings oauth;
    private final RecipeOAuthConnections connections;

    RecipeIntegrationAccess(
            RecipeIntegrationGrantRepository grants,
            CurrentAccount current,
            CurrentRoles roles,
            AccountWriteLock lock,
            FindByIndexNameSessionRepository<? extends Session> sessions,
            Clock clock,
            @Value("${jausi.recipe-import.enabled:false}") boolean importEnabled,
            @Value("${jausi.recipe-integration.external-enabled:false}") boolean externalEnabled,
            @Value("${jausi.recipe-integration.allow-all-users:false}") boolean allowAll,
            @Value("${jausi.recipe-integration.allowed-accounts:}") String allowed,
            @Value("${jausi.recipe-integration.catalog-enabled:false}") boolean catalogEnabled,
            @Value("${jausi.recipe-integration.editor-accounts:}") String editors,
            @Value(
                            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
                    boolean strictIdentity,
            RecipeOAuthSettings oauth,
            RecipeOAuthConnections connections) {
        this.grants = grants;
        this.current = current;
        this.roles = roles;
        this.lock = lock;
        this.sessions = sessions;
        this.clock = clock;
        this.enabled = importEnabled && externalEnabled;
        this.allowAll = allowAll;
        this.allowed = allowed;
        this.catalogEnabled = catalogEnabled;
        this.editors = editors;
        this.strictIdentity = strictIdentity;
        this.oauth = oauth;
        this.connections = connections;
    }

    public record Summary(UUID id, List<String> scopes, Instant expiresAt) {}

    public record Issued(UUID id, List<String> scopes, Instant expiresAt, String token) {}

    public record Authorization(long owner, List<String> scopes) {
        public long require(String scope) {
            if (!scopes.contains(scope)) throw forbidden();
            return owner;
        }
    }

    public boolean eligible(long owner) {
        return enabled && (allowAll || listed(allowed, owner));
    }

    public boolean oauthEnabled() {
        return oauth.enabled();
    }

    public boolean catalogEnabled() {
        return catalogEnabled;
    }

    /**
     * Explicit editorial grant plus present, privileged browser identity; no automatic role
     * inheritance.
     */
    public boolean canEditCatalog(long owner) {
        return catalogEnabled && listed(editors, owner) && editorialRole(roles.sensitiveRoles());
    }

    public boolean canPublishCatalog(long owner) {
        return canEditCatalog(owner)
                && roles.sensitiveRoles().stream()
                        .anyMatch(role -> role == AppRole.ADMIN || role == AppRole.OWNER);
    }

    @Transactional
    Issued issue(String sessionId, List<String> scopes) {
        Account account = current.get();
        validateScopes(account, scopes);
        if (scopes.contains(PROPOSE) && !canEditCatalog(account.getId())) throw forbidden();
        return createGrant(account.getId(), sessionId, scopes, "jr_");
    }

    void validateOAuthConsent(List<String> scopes) {
        if (!oauth.enabled()) throw unavailable();
        Account owner = current.get();
        validateOAuthScopes(owner, scopes);
        if (scopes.contains(PROPOSE) && !canEditCatalog(owner.getId())) throw forbidden();
    }

    @Transactional
    RecipeOAuthConnections.Tokens issueOAuth(long owner, String sessionId, List<String> scopes) {
        if (!oauth.enabled()) throw unavailable();
        Session issued = sessions.findById(sessionId);
        if (issued == null || issued.isExpired()) throw unauthenticated();
        Object saved =
                issued.getAttribute(
                        HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
        if (!(saved instanceof SecurityContext context)) throw unauthenticated();
        SecurityContext prior = SecurityContextHolder.getContext();
        try {
            SecurityContextHolder.setContext(context);
            Account account = current.get();
            if (account.getId() != owner || !PersonalSessionBinding.matches(account, issued))
                throw unauthenticated();
            validateOAuthScopes(account, scopes);
            if (scopes.contains(PROPOSE)
                    && (new NormalView().enabled(issued)
                            || !catalogEnabled
                            || !listed(editors, owner)
                            || !editorialRole(roles.integrationRoles(account)))) throw forbidden();
            if (scopes.contains(RecipeOAuthSettings.OFFLINE))
                return connections.create(account, scopes, this::eligible);
            Issued grant = createGrant(owner, sessionId, scopes, "jo_");
            return new RecipeOAuthConnections.Tokens(grant.token(), null, grant.scopes());
        } finally {
            SecurityContextHolder.setContext(prior);
        }
    }

    private void validateOAuthScopes(Account account, List<String> scopes) {
        if (scopes.contains(RecipeOAuthSettings.OFFLINE)
                && (!oauth.refreshEnabled() || scopes.contains(PROPOSE))) throw forbidden();
        validateScopes(
                account,
                scopes.stream().filter(s -> !RecipeOAuthSettings.OFFLINE.equals(s)).toList());
    }

    RecipeOAuthConnections.Tokens refreshOffline(String token, String scope) {
        return connections.rotate(token, scope, this::eligible);
    }

    public String cookingUrl(long id) {
        return oauth.enabled() ? oauth.issuer() + "/recipes/" + id + "?cook=1" : null;
    }

    private void validateScopes(Account account, List<String> scopes) {
        if (!eligible(account.getId()) || (account.isLinked() && !strictIdentity))
            throw unavailable();
        if (scopes == null
                || scopes.isEmpty()
                || scopes.size() > SCOPES.size()
                || scopes.stream().anyMatch(scope -> scope == null || !SCOPES.contains(scope))
                || scopes.stream().distinct().count() != scopes.size())
            throw ApiException.validation("other", "INVALID");
    }

    private Issued createGrant(long owner, String sessionId, List<String> scopes, String prefix) {
        if (sessionId == null || sessionId.isBlank()) throw unauthenticated();
        if (!lock.acquire(owner)) throw unauthenticated();
        Instant now = clock.instant();
        grants.deleteByAccountIdAndExpiresAtLessThanEqual(owner, now);
        if (grants.findByAccountIdAndExpiresAtAfterOrderByExpiresAtDesc(owner, now).size() >= 5)
            throw ApiException.conflict("Too many active integration grants.");
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = prefix + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        UUID id = UUID.randomUUID();
        Instant expiration = now.plus(15, ChronoUnit.MINUTES);
        List<String> requested = scopes.stream().sorted().toList();
        grants.saveAndFlush(
                new RecipeIntegrationGrant(
                        id, owner, sessionId, digest(token), requested, expiration));
        return new Issued(id, requested, expiration, token);
    }

    @Transactional(readOnly = true)
    List<Summary> list() {
        long owner = current.id();
        if (!eligible(owner)) throw unavailable();
        return grants
                .findByAccountIdAndExpiresAtAfterOrderByExpiresAtDesc(owner, clock.instant())
                .stream()
                .map(grant -> new Summary(grant.id(), grant.scopes(), grant.expiresAt()))
                .toList();
    }

    @Transactional
    void revoke(UUID id) {
        long owner = current.id();
        // Allow users to revoke previously issued grants even when eligibility was removed.
        if (!lock.acquire(owner)) throw unauthenticated();
        grants.delete(
                grants.findByIdAndAccountId(id, owner)
                        .orElseThrow(RecipeIntegrationAccess::unavailable));
    }

    @Transactional(readOnly = true)
    public Authorization authenticate(String header) {
        return authenticate(header, false);
    }

    @Transactional(readOnly = true)
    public Authorization authenticateMcp(String header) {
        return authenticate(header, true);
    }

    private Authorization authenticate(String header, boolean mcp) {
        if (!enabled) throw unavailable();
        if (header == null
                || (!header.matches("Bearer jr_[A-Za-z0-9_-]{43}")
                        && !(mcp
                                && oauth.enabled()
                                && header.matches("Bearer jo_[A-Za-z0-9_-]{43}"))))
            throw unauthenticated();
        if (mcp && header.startsWith("Bearer jo_") && oauth.refreshEnabled()) {
            var offline = connections.authenticate(header.substring(7), this::eligible);
            if (offline.isPresent()) return offline.get();
        }
        RecipeIntegrationGrant grant =
                grants.findByTokenHash(digest(header.substring(7)))
                        .filter(row -> row.expiresAt().isAfter(clock.instant()))
                        .orElseThrow(RecipeIntegrationAccess::unauthenticated);
        if (!eligible(grant.owner())) throw unauthenticated();
        Session issued = sessions.findById(grant.sessionId());
        if (issued == null || issued.isExpired()) throw unauthenticated();
        Object saved =
                issued.getAttribute(
                        HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
        if (!(saved instanceof SecurityContext context)) throw unauthenticated();
        // Reuse the live session/account checks without exposing its roles to external controllers.
        // Never install this context outside this short check or persist it in the external chain.
        SecurityContext prior = SecurityContextHolder.getContext();
        try {
            SecurityContextHolder.setContext(context);
            Account owner = current.get();
            if (owner.getId() != grant.owner()
                    || (owner.isLinked() && !strictIdentity)
                    || !PersonalSessionBinding.matches(owner, issued)) throw unauthenticated();
            List<String> scopes = grant.scopes();
            if (scopes.contains(PROPOSE)
                    && (new NormalView().enabled(issued)
                            || !catalogEnabled
                            || !listed(editors, owner.getId())
                            || !editorialRole(roles.integrationRoles(owner))))
                scopes = scopes.stream().filter(scope -> !PROPOSE.equals(scope)).toList();
            return new Authorization(owner.getId(), scopes);
        } finally {
            SecurityContextHolder.setContext(prior);
        }
    }

    private static boolean editorialRole(Set<AppRole> roles) {
        return roles.stream()
                .anyMatch(role ->
                        role == AppRole.MODERATOR
                                || role == AppRole.ADMIN
                                || role == AppRole.OWNER);
    }

    private static boolean listed(String configured, long owner) {
        return List.of(configured.split(",")).stream()
                .map(String::strip)
                .anyMatch(value -> value.equals(Long.toString(owner)));
    }

    private static String digest(String token) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static AuthenticationCredentialsNotFoundException unauthenticated() {
        return new AuthenticationCredentialsNotFoundException("Invalid integration grant.");
    }

    private static ApiException unavailable() {
        return ApiException.notFound("Recipe integration unavailable.");
    }

    private static ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }
}
