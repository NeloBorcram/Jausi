package at.jausi.account;

import at.jausi.web.ApiException;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** OAuth authorization delegates only Jausi recipe grants, never general identity credentials. */
@RestController
class RecipeOAuthController {
    private static final String CONSENT = "/api/v1/recipe-oauth/consent";
    private static final String CONNECTIONS = "/api/v1/recipe-oauth/connections";
    private static final String UI = "/recipes/oauth-consent";
    private final RecipeOAuthSettings settings;
    private final RecipeOAuthAccess oauth;
    private final CurrentAccount current;
    private final RecipeOAuthConnections connections;
    private final boolean identityEnabled;

    RecipeOAuthController(
            RecipeOAuthSettings settings,
            RecipeOAuthAccess oauth,
            CurrentAccount current,
            RecipeOAuthConnections connections,
            @Value("${jausi.identity.enabled:false}") boolean identityEnabled) {
        this.settings = settings;
        this.oauth = oauth;
        this.current = current;
        this.connections = connections;
        this.identityEnabled = identityEnabled;
    }

    @GetMapping(RecipeOAuthSettings.AUTHORIZATION_SERVER)
    ResponseEntity<Map<String, Object>> authorizationMetadata() {
        requireEnabled();
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("issuer", settings.issuer());
        metadata.put("authorization_endpoint", settings.issuer() + "/oauth/authorize");
        metadata.put("token_endpoint", settings.issuer() + "/oauth/token");
        metadata.put("response_types_supported", List.of("code"));
        metadata.put(
                "grant_types_supported",
                settings.refreshEnabled()
                        ? List.of("authorization_code", "refresh_token")
                        : List.of("authorization_code"));
        metadata.put("code_challenge_methods_supported", List.of("S256"));
        metadata.put("token_endpoint_auth_methods_supported", List.of("none"));
        metadata.put("scopes_supported", settings.scopes());
        metadata.put("authorization_response_iss_parameter_supported", true);
        if (settings.refreshEnabled())
            metadata.put("revocation_endpoint", settings.issuer() + "/oauth/revoke");
        return noStore(metadata);
    }

    @GetMapping({
        RecipeOAuthSettings.METADATA,
        RecipeOAuthSettings.METADATA + RecipeOAuthSettings.MCP
    })
    ResponseEntity<Map<String, Object>> resourceMetadata() {
        requireEnabled();
        return noStore(
                Map.of(
                        "resource", settings.resource(),
                        "authorization_servers", List.of(settings.issuer()),
                        "scopes_supported", settings.resourceScopes(),
                        "bearer_methods_supported", List.of("header")));
    }

    @GetMapping("/oauth/authorize")
    ResponseEntity<Void> authorize(HttpServletRequest request) {
        requireEnabled();
        Map<String, String> input = parameters(request);
        List<String> scopes = oauth.validateAuthorization(input);
        Long owner = null;
        try {
            owner = current.id();
        } catch (AuthenticationException signedOut) {
            // Authentication is the existing Jausi/Keycloak flow, not a second login system.
        }
        oauth.begin(request.getSession(true), input, scopes, owner);
        String next =
                owner != null
                        ? UI
                        : identityEnabled
                                ? "/oauth2/authorization/keycloak"
                                : "/login?returnTo=%2Frecipes%2Foauth-consent";
        return ResponseEntity.status(HttpStatus.SEE_OTHER)
                .location(URI.create(next))
                .cacheControl(CacheControl.noStore())
                .header("Referrer-Policy", "no-referrer")
                .build();
    }

    @GetMapping(CONSENT)
    ResponseEntity<RecipeOAuthAccess.Consent> consent(HttpServletRequest request) {
        return noStore(oauth.consent(request.getSession(false)));
    }

    record Decision(String requestId, Boolean approved) {}

    @PostMapping(CONSENT)
    ResponseEntity<RecipeOAuthAccess.Callback> decide(
            @RequestBody Decision input, HttpServletRequest request) {
        return noStore(
                oauth.decide(request.getSession(false), input.requestId(), input.approved()));
    }

    @PostMapping(path = "/oauth/token", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    ResponseEntity<Map<String, Object>> token(HttpServletRequest request) {
        requireEnabled();
        try {
            if (request.getQueryString() != null
                    || request.getHeader("Origin") != null
                    || request.getHeader("Authorization") != null)
                throw new RecipeOAuthAccess.OAuthFailure("invalid_request");
            Map<String, String> input;
            try {
                input = parameters(request);
            } catch (ApiException invalid) {
                throw new RecipeOAuthAccess.OAuthFailure("invalid_request");
            }
            var issued = oauth.exchange(input);
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("access_token", issued.token());
            response.put("token_type", "Bearer");
            response.put("expires_in", 900);
            response.put("scope", String.join(" ", issued.scopes()));
            if (issued.refreshToken() != null) response.put("refresh_token", issued.refreshToken());
            return noStore(response);
        } catch (RecipeOAuthAccess.OAuthFailure rejected) {
            return ResponseEntity.badRequest()
                    .cacheControl(CacheControl.noStore())
                    .header("Pragma", "no-cache")
                    .body(Map.of("error", rejected.error()));
        }
    }

    @PostMapping(path = "/oauth/revoke", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    ResponseEntity<?> revoke(HttpServletRequest request) {
        if (!settings.refreshEnabled()) throw ApiException.notFound("Recipe OAuth unavailable.");
        try {
            if (request.getQueryString() != null
                    || request.getHeader("Origin") != null
                    || request.getHeader("Authorization") != null)
                throw new RecipeOAuthAccess.OAuthFailure("invalid_request");
            Map<String, String> input = parameters(request);
            if (!settings.clientId().equals(input.get("client_id")))
                throw new RecipeOAuthAccess.OAuthFailure("invalid_client");
            if (!settings.resource().equals(input.get("resource")))
                throw new RecipeOAuthAccess.OAuthFailure("invalid_target");
            if (input.get("token") == null
                    || input.get("token").isBlank()
                    || !List.of("token", "client_id", "resource", "token_type_hint")
                            .containsAll(input.keySet()))
                throw new RecipeOAuthAccess.OAuthFailure("invalid_request");
            connections.revokeToken(input.get("token"));
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .header("Pragma", "no-cache")
                    .build();
        } catch (ApiException invalid) {
            return revocationError("invalid_request");
        } catch (RecipeOAuthAccess.OAuthFailure rejected) {
            return revocationError(rejected.error());
        }
    }

    private ResponseEntity<Map<String, String>> revocationError(String error) {
        return ResponseEntity.badRequest()
                .cacheControl(CacheControl.noStore())
                .header("Pragma", "no-cache")
                .body(Map.of("error", error));
    }

    @GetMapping(CONNECTIONS)
    ResponseEntity<List<RecipeOAuthConnections.Summary>> connections() {
        return noStore(connections.list());
    }

    @DeleteMapping(CONNECTIONS + "/{id}")
    ResponseEntity<Void> disconnect(@PathVariable UUID id) {
        connections.disconnect(id);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static Map<String, String> parameters(HttpServletRequest request) {
        Map<String, String> input = new LinkedHashMap<>();
        if (request.getParameterMap().size() > 16) throw invalid();
        request.getParameterMap()
                .forEach((key, values) -> {
                    if (key.length() > 64
                            || values == null
                            || values.length != 1
                            || values[0].length() > 2048) throw invalid();
                    input.put(key, values[0]);
                });
        return input;
    }

    private void requireEnabled() {
        if (!settings.enabled()) throw ApiException.notFound("Recipe OAuth unavailable.");
    }

    private static ApiException invalid() {
        return ApiException.validation("other", "INVALID");
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("Pragma", "no-cache")
                .header("Referrer-Policy", "no-referrer")
                .body(body);
    }
}
