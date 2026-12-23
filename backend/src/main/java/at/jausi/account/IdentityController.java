package at.jausi.account;

import at.jausi.web.ApiException;
import at.jausi.web.Input;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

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
    void migrate(
            @Valid @RequestBody(required = false) MigrationRequest migration,
            HttpServletRequest request) {
        Account account = current.get();
        if (!enabled || account.isLinked()) {
            throw migrationUnavailable();
        }
        HttpSession session = request.getSession();
        session.removeAttribute(IdentityMigration.SESSION_KEY);
        String replacement = null;
        if (migration != null) {
            replacement = migration.replacementEmail();
            if (replacement == null || replacement.isBlank()) {
                throw ApiException.validation("replacementEmail", "REQUIRED");
            }
            if (replacement.length() > 254) {
                throw ApiException.validation("replacementEmail", "TOO_LONG");
            }
            if (Input.hasControlOrLineBreak(replacement)
                    || replacement.indexOf('@') <= 0
                    || replacement.indexOf('@') == replacement.length() - 1) {
                throw ApiException.validation("replacementEmail", "INVALID_EMAIL");
            }
            Object marker = session.getAttribute(LegacyPasswordProof.SESSION_KEY);
            session.removeAttribute(LegacyPasswordProof.SESSION_KEY);
            if (!(marker instanceof LegacyPasswordProof proof)
                    || !proof.consumeFor(account.getId())) {
                throw migrationUnavailable();
            }
        } else {
            LegacyPasswordProof.clear(session);
        }
        session.setAttribute(
                IdentityMigration.SESSION_KEY,
                new IdentityMigration(
                        account.getId(), Instant.now().plusSeconds(300), replacement));
    }

    private static ApiException migrationUnavailable() {
        return new ApiException(
                HttpStatus.FORBIDDEN, "FORBIDDEN", "Migration unavailable.", List.of());
    }

    record MigrationRequest(
            @NotBlank(message = "REQUIRED")
                    @Email(message = "INVALID_EMAIL")
                    @Size(max = 254, message = "TOO_LONG")
                    String replacementEmail) {
        MigrationRequest {
            replacementEmail = Account.normalizeEmail(replacementEmail);
        }
    }

    record Options(boolean enabled, boolean canMigrate, boolean linked) {}
}
