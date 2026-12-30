package at.jausi.account;

import at.jausi.web.ApiException;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** OAuth authorization delegates only Jausi recipe grants, never general identity credentials. */
@RestController
class RecipeOAuthController {
    private static final String CONSENT = "/api/v1/recipe-oauth/consent";
    private static final String UI = "/recipes/oauth-consent";
    private final RecipeOAuthSettings settings;
    private final RecipeOAuthAccess oauth;
    private final CurrentAccount current;
    private final boolean identityEnabled;

    RecipeOAuthController(
            RecipeOAuthSettings settings,
            RecipeOAuthAccess oauth,
            CurrentAccount current,
            @Value("${jausi.identity.enabled:false}") boolean identityEnabled) {
        this.settings = settings;
        this.oauth = oauth;
        this.current = current;
        this.identityEnabled = identityEnabled;
    }

    @GetMapping(RecipeOAuthSettings.AUTHORIZATION_SERVER)
    ResponseEntity<Map<String, Object>> authorizationMetadata() {
        requireEnabled();
        return noStore(
                Map.of(
                        "issuer", settings.issuer(),
                        "authorization_endpoint", settings.issuer() + "/oauth/authorize",
                        "token_endpoint", settings.issuer() + "/oauth/token",
                        "response_types_supported", List.of("code"),
                        "grant_types_supported", List.of("authorization_code"),
                        "code_challenge_methods_supported", List.of("S256"),
                        "token_endpoint_auth_methods_supported", List.of("none"),
                        "scopes_supported", settings.scopes(),
                        "authorization_response_iss_parameter_supported", true));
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
                        "scopes_supported", settings.scopes(),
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
            return noStore(
                    Map.of(
                            "access_token",
                            issued.token(),
                            "token_type",
                            "Bearer",
                            "expires_in",
                            900,
                            "scope",
                            String.join(" ", issued.scopes())));
        } catch (RecipeOAuthAccess.OAuthFailure rejected) {
            return ResponseEntity.badRequest()
                    .cacheControl(CacheControl.noStore())
                    .header("Pragma", "no-cache")
                    .body(Map.of("error", rejected.error()));
        }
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
