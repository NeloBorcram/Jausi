package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Objects;

/** Accepts only a signed logout delivery, never a browser session or request-supplied identity. */
@RestController
@ConditionalOnProperty(name = "jausi.identity.backchannel-logout-enabled", havingValue = "true")
class BackChannelLogoutController {
    private final BackChannelLogoutTokenVerifier verifier;
    private final BackChannelRevocationStore store;
    private final String issuer;
    private final String clientId;

    BackChannelLogoutController(
            BackChannelLogoutTokenVerifier verifier,
            BackChannelRevocationStore store,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}") String issuer,
            @Value("${spring.security.oauth2.client.registration.keycloak.client-id:}")
                    String clientId) {
        this.verifier = Objects.requireNonNull(verifier);
        this.store = Objects.requireNonNull(store);
        this.issuer = Objects.requireNonNull(issuer);
        this.clientId = Objects.requireNonNull(clientId);
    }

    @PostMapping(
            path = "/api/auth/backchannel-logout",
            consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
    ResponseEntity<Void> receive(
            @RequestParam MultiValueMap<String, String> form, HttpServletRequest request) {
        // The staging IdP calls the internal Compose service, not public Caddy.
        // Host and forwarding checks are additional routing guards, not authentication.
        if (!"staging-app:8080".equals(request.getHeader("Host"))
                || request.getHeader("Forwarded") != null
                || request.getHeader("X-Forwarded-For") != null
                || request.getHeader("X-Forwarded-Host") != null
                || request.getHeader("X-Forwarded-Proto") != null) {
            return response(HttpStatus.NOT_FOUND);
        }
        // Never allow tokens in URL queries, duplicate values, or ambiguous form inputs.
        var tokens = form.get("logout_token");
        if (request.getQueryString() != null
                || form.size() != 1
                || tokens == null
                || tokens.size() != 1) {
            return response(HttpStatus.BAD_REQUEST);
        }
        return logout(tokens.getFirst());
    }

    ResponseEntity<Void> logout(String logoutToken) {
        Jwt verified;
        try {
            verified = verifier.verify(logoutToken);
        } catch (JwtException invalid) {
            return response(HttpStatus.BAD_REQUEST);
        }

        try {
            var outcome =
                    store.record(
                            issuer,
                            clientId,
                            verified.getClaimAsString("sid"),
                            verified.getSubject(),
                            verified.getId(),
                            verified.getExpiresAt());
            return response(
                    switch (outcome) {
                        case RECORDED, REPLAY -> HttpStatus.OK;
                        case CONFLICT -> HttpStatus.BAD_REQUEST;
                    });
        } catch (IllegalArgumentException invalid) {
            return response(HttpStatus.BAD_REQUEST);
        } catch (RuntimeException unavailable) {
            // Do not include an identity, token, or persistence diagnostics in the response.
            return response(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    private static ResponseEntity<Void> response(HttpStatus status) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).build();
    }
}
