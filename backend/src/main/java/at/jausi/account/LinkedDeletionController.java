package at.jausi.account;

import at.jausi.security.SessionLogin;
import at.jausi.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

@RestController
class LinkedDeletionController {
    private final CurrentAccount current;
    private final LinkedDeletionConfiguration.Runtime runtime;
    private final SessionLogin sessions;
    private final Clock clock;

    LinkedDeletionController(
            CurrentAccount current,
            LinkedDeletionConfiguration.Runtime runtime,
            SessionLogin sessions,
            Clock clock) {
        this.current = current;
        this.runtime = runtime;
        this.sessions = sessions;
        this.clock = clock;
    }

    @GetMapping("/api/account/deletion")
    ResponseEntity<Map<String, Boolean>> capability(HttpServletRequest request) {
        Account account = current.get();
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        boolean ready =
                authentication != null
                        && authentication.getPrincipal() instanceof LinkedOidcUser user
                        && AccountDeletionReauthentication.ready(
                                request.getSession(false), account.getId(), user, clock.instant());
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(
                        Map.of(
                                "enabled",
                                runtime.enabled() && runtime.service().eligible(account),
                                "linked",
                                account.isLinked(),
                                "canConfirm",
                                ready));
    }

    @PostMapping("/api/account/deletion/reauthenticate")
    ResponseEntity<Map<String, String>> reauthenticate(HttpServletRequest request) {
        Account account = current.get();
        if (!runtime.enabled() || !runtime.service().eligible(account)) throw denied();
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null
                || !(authentication.getPrincipal() instanceof LinkedOidcUser user)) throw denied();
        AccountDeletionReauthentication.begin(request.getSession(), account, user, clock.instant());
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(Map.of("authorizationUrl", "/oauth2/authorization/keycloak"));
    }

    @PostMapping("/api/account/deletion")
    ResponseEntity<Map<String, String>> delete(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request,
            HttpServletResponse response) {
        Account account = current.get();
        if (!runtime.enabled()) throw denied();
        if (body == null || body.size() != 1 || !Boolean.TRUE.equals(body.get("confirmed")))
            throw ApiException.validation("confirmed", "INVALID");
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication.getPrincipal() instanceof LinkedOidcUser user)
                || !AccountDeletionReauthentication.consume(
                        request.getSession(false), account.getId(), user, clock.instant()))
            throw denied();
        var result = runtime.service().delete(account);
        if (result == LinkedAccountDeletion.Result.NOT_FOUND_OR_UNAVAILABLE) throw denied();
        sessions.logout(request, response);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(Map.of("status", result.name()));
    }

    private static ApiException denied() {
        return new ApiException(
                HttpStatus.FORBIDDEN, "FORBIDDEN", "Account deletion unavailable.", List.of());
    }
}
