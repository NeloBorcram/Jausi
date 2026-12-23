package at.jausi.account;

import at.jausi.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class IdentityController {
    private final boolean enabled;
    private final CurrentAccount current;

    IdentityController(
            @Value("${jausi.identity.enabled:false}") boolean enabled, CurrentAccount current) {
        this.enabled = enabled;
        this.current = current;
    }

    @GetMapping("/api/auth/options")
    Options options() {
        if (!enabled) return new Options(false, false, false);
        try {
            boolean linked = current.get().isLinked();
            return new Options(true, !linked, linked);
        } catch (AuthenticationException exception) {
            return new Options(true, false, false);
        }
    }

    @PostMapping("/api/auth/migrate")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void migrate(HttpServletRequest request) {
        Account account = current.get();
        if (!enabled || account.isLinked()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Migration unavailable.", List.of());
        }
        request.getSession()
                .setAttribute(
                        IdentityMigration.SESSION_KEY,
                        new IdentityMigration(account.getId(), Instant.now().plusSeconds(300)));
    }

    record Options(boolean enabled, boolean canMigrate, boolean linked) {}
}
