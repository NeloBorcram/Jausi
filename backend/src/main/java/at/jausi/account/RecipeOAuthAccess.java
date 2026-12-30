package at.jausi.account;

import at.jausi.web.ApiException;

import jakarta.servlet.http.HttpSession;

import org.springframework.security.core.AuthenticationException;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Short-lived single-instance authorization transactions; no raw code or verifier is persisted. */
@Service
public class RecipeOAuthAccess {
    private static final String SESSION_KEY = RecipeOAuthAccess.class.getName() + ".pending";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int CAPACITY = 4096;
    private static final long REQUEST_LIFETIME = 600;
    private static final long CODE_LIFETIME = 120;
    private final RecipeOAuthSettings settings;
    private final RecipeIntegrationAccess access;
    private final CurrentAccount current;
    private final Clock clock;
    private final Map<String, Pending> pending = new HashMap<>();
    private final Map<String, Code> codes = new HashMap<>();

    RecipeOAuthAccess(
            RecipeOAuthSettings settings,
            RecipeIntegrationAccess access,
            CurrentAccount current,
            Clock clock) {
        this.settings = settings;
        this.access = access;
        this.current = current;
        this.clock = clock;
    }

    private record Pending(
            String id,
            String state,
            String challenge,
            List<String> scopes,
            Instant expiresAt,
            Long owner) {
        @Override
        public String toString() {
            return "Pending[redacted]";
        }
    }

    private record Code(
            String sessionId,
            long owner,
            String challenge,
            List<String> scopes,
            Instant expiresAt) {
        @Override
        public String toString() {
            return "Code[redacted]";
        }
    }

    record Consent(String requestId, String clientId, List<String> scopes) {}

    record Callback(String redirectUri) {}

    public static boolean hasPending(HttpSession session) {
        return session != null && session.getAttribute(SESSION_KEY) instanceof String;
    }

    private void requireEnabled() {
        if (!settings.enabled()) throw ApiException.notFound("Recipe OAuth unavailable.");
    }

    /** Validate all external input before creating a session or showing consent. */
    List<String> validateAuthorization(Map<String, String> input) {
        requireEnabled();
        if (!input.keySet()
                        .containsAll(
                                List.of(
                                        "response_type",
                                        "client_id",
                                        "redirect_uri",
                                        "scope",
                                        "state",
                                        "code_challenge",
                                        "code_challenge_method",
                                        "resource"))
                || !"code".equals(input.get("response_type"))
                || !settings.clientId().equals(input.get("client_id"))
                || !settings.redirectUri().equals(input.get("redirect_uri"))
                || !settings.resource().equals(input.get("resource"))
                || !"S256".equals(input.get("code_challenge_method"))
                || !input.get("code_challenge").matches("[A-Za-z0-9_-]{43}")
                || input.get("state").isBlank()
                || input.get("state").length() > 512
                || input.get("state").chars().anyMatch(Character::isISOControl)
                || input.get("scope").length() > 160
                || input.containsKey("request")
                || input.containsKey("request_uri")) throw invalid();
        List<String> scopes = List.of(input.get("scope").split(" ", -1));
        if (!settings.scopes().containsAll(scopes) || scopes.size() != new HashSet<>(scopes).size())
            throw invalid();
        if (scopes.contains(RecipeOAuthSettings.OFFLINE)
                && (scopes.size() < 2 || scopes.contains(RecipeIntegrationAccess.PROPOSE)))
            throw invalid();
        return scopes.stream().sorted().toList();
    }

    synchronized void begin(
            HttpSession session, Map<String, String> input, List<String> scopes, Long owner) {
        requireEnabled();
        if (owner != null) access.validateOAuthConsent(scopes);
        purge();
        if (session.getAttribute(SESSION_KEY) instanceof String previous) pending.remove(previous);
        if (pending.size() >= CAPACITY)
            throw ApiException.conflict("Too many pending authorizations.");
        String id = UUID.randomUUID().toString();
        pending.put(
                id,
                new Pending(
                        id,
                        input.get("state"),
                        input.get("code_challenge"),
                        scopes,
                        clock.instant().plusSeconds(REQUEST_LIFETIME),
                        owner));
        session.setAttribute(SESSION_KEY, id);
    }

    synchronized Consent consent(HttpSession session) {
        requireEnabled();
        Pending request = pending(session);
        long owner = current.id();
        if (request.owner() != null && request.owner() != owner) throw invalid();
        access.validateOAuthConsent(request.scopes());
        pending.put(
                request.id(),
                new Pending(
                        request.id(),
                        request.state(),
                        request.challenge(),
                        request.scopes(),
                        request.expiresAt(),
                        owner));
        return new Consent(request.id(), settings.clientId(), request.scopes());
    }

    synchronized Callback decide(HttpSession session, String requestId, Boolean approved) {
        requireEnabled();
        Pending request = pending(session);
        long owner = current.id();
        // A consent screen must have been loaded by the current authenticated account.
        if (request.owner() == null
                || request.owner() != owner
                || !request.id().equals(requestId)
                || approved == null) throw invalid();
        access.validateOAuthConsent(request.scopes());
        if (approved && codes.size() >= CAPACITY)
            throw ApiException.conflict("Too many pending authorizations.");
        pending.remove(request.id());
        session.removeAttribute(SESSION_KEY);
        if (!approved) return callback(request.state(), "error", "access_denied");
        String code = randomToken();
        codes.put(
                digest(code),
                new Code(
                        session.getId(),
                        owner,
                        request.challenge(),
                        request.scopes(),
                        clock.instant().plusSeconds(CODE_LIFETIME)));
        return callback(request.state(), "code", code);
    }

    private Pending pending(HttpSession session) {
        purge();
        if (session == null || !(session.getAttribute(SESSION_KEY) instanceof String id))
            throw invalid();
        Pending request = pending.get(id);
        if (request == null) throw invalid();
        return request;
    }

    private Callback callback(String state, String key, String value) {
        return new Callback(
                settings.redirectUri()
                        + "?"
                        + key
                        + "="
                        + encode(value)
                        + "&state="
                        + encode(state)
                        + "&iss="
                        + encode(settings.issuer()));
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private synchronized Code consume(Map<String, String> input) {
        purge();
        String code = input.get("code");
        String verifier = input.get("code_verifier");
        if (code == null
                || !code.matches("[A-Za-z0-9_-]{43}")
                || verifier == null
                || !verifier.matches("[A-Za-z0-9._~-]{43,128}"))
            throw new OAuthFailure("invalid_grant");
        Code grant = codes.get(digest(code));
        if (grant == null
                || !MessageDigest.isEqual(
                        grant.challenge().getBytes(StandardCharsets.US_ASCII),
                        digest(verifier).getBytes(StandardCharsets.US_ASCII)))
            throw new OAuthFailure("invalid_grant");
        if (input.containsKey("scope")) throw new OAuthFailure("invalid_scope");
        // Removal occurs before issuance. Concurrent exchanges, failures and restarts fail closed.
        return codes.remove(digest(code));
    }

    RecipeOAuthConnections.Tokens exchange(Map<String, String> input) {
        requireEnabled();
        if (!settings.clientId().equals(input.get("client_id")))
            throw new OAuthFailure("invalid_client");
        if (!settings.resource().equals(input.get("resource")))
            throw new OAuthFailure("invalid_target");
        if (input.containsKey("client_secret")) throw new OAuthFailure("invalid_client");
        if ("refresh_token".equals(input.get("grant_type"))) {
            if (!settings.refreshEnabled()) throw new OAuthFailure("unsupported_grant_type");
            if (!List.of("grant_type", "client_id", "resource", "refresh_token", "scope")
                    .containsAll(input.keySet())) throw new OAuthFailure("invalid_request");
            return access.refreshOffline(input.get("refresh_token"), input.get("scope"));
        }
        if (!"authorization_code".equals(input.get("grant_type")))
            throw new OAuthFailure("unsupported_grant_type");
        if (!settings.redirectUri().equals(input.get("redirect_uri")))
            throw new OAuthFailure("invalid_grant");
        Code grant = consume(input);
        try {
            return access.issueOAuth(grant.owner(), grant.sessionId(), grant.scopes());
        } catch (AuthenticationException | ApiException rejected) {
            throw new OAuthFailure("invalid_grant");
        }
    }

    private void purge() {
        Instant now = clock.instant();
        pending.values().removeIf(value -> !value.expiresAt().isAfter(now));
        codes.values().removeIf(value -> !value.expiresAt().isAfter(now));
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String digest(String value) {
        try {
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(value.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static ApiException invalid() {
        return ApiException.validation("other", "INVALID");
    }

    static final class OAuthFailure extends RuntimeException {
        private final String error;

        OAuthFailure(String error) {
            super(error);
            this.error = error;
        }

        String error() {
            return error;
        }
    }
}
