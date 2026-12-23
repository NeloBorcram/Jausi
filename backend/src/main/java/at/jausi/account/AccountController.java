package at.jausi.account;

import at.jausi.account.AccountService.EmailAlreadyRegisteredException;
import at.jausi.account.AccountService.WrongPasswordException;
import at.jausi.security.LoginAttempts;
import at.jausi.security.SessionLogin;
import at.jausi.web.ApiError;
import at.jausi.web.ApiException;
import at.jausi.web.Input;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;

/** /api/account and /api/session per api/openapi.yaml (US-23, US-24, US-26). */
@RestController
@RequestMapping("/api")
class AccountController {
    private static final Logger LOG = LoggerFactory.getLogger(AccountController.class);
    // Single source of the limits; the annotations below and the login checks use them
    // (api/openapi.yaml: Credentials).
    private static final int MAX_PASSWORD_BYTES = 72;
    private static final int MAX_PASSWORD_LENGTH = 64;
    private static final int MIN_PASSWORD_LENGTH = 8;
    private static final int MAX_EMAIL_LENGTH = 254;

    @Value("${jausi.identity.enabled:false}")
    private boolean identityEnabled;

    private final AccountService accountService;
    private final CurrentAccount currentAccount;
    private final SessionLogin sessionLogin;
    private final LoginAttempts loginAttempts;

    AccountController(
            AccountService accountService,
            CurrentAccount currentAccount,
            SessionLogin sessionLogin,
            LoginAttempts loginAttempts) {
        this.loginAttempts = loginAttempts;
        this.accountService = accountService;
        this.currentAccount = currentAccount;
        this.sessionLogin = sessionLogin;
    }

    @PostMapping("/account")
    @ResponseStatus(HttpStatus.CREATED)
    AccountResponse register(
            @Valid @RequestBody Credentials credentials,
            HttpServletRequest request,
            HttpServletResponse response) {
        if (identityEnabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Use centralized registration.", List.of());
        }
        Account account = accountService.register(credentials.email(), credentials.password());
        sessionLogin.login(account.getEmail(), credentials.password(), request, response);
        return AccountResponse.of(account);
    }

    @DeleteMapping("/account")
    ResponseEntity<?> delete(
            @Valid @RequestBody PasswordConfirmation confirmation,
            HttpServletRequest request,
            HttpServletResponse response) {
        Account account = currentAccount.get();
        long retryAfter = loginAttempts.tryAcquireDeletion(account.getId());
        if (retryAfter > 0) {
            return ApiException.tooManyAttempts().toResponse(retryAfter);
        }
        try {
            accountService.delete(account, confirmation.password());
        } catch (WrongPasswordException exception) {
            throw exception; // stays counted
        } catch (RuntimeException exception) {
            // Not a wrong password (e.g. the database is down): do not count it.
            loginAttempts.cancelDeletion(account.getId());
            throw exception;
        }
        loginAttempts.releaseDeletion(account.getId());
        try {
            accountService.endSessions(account.getEmail());
        } catch (RuntimeException exception) {
            // The account is gone; sessions bound to its id are useless, so the request still
            // succeeds.
            LOG.warn("Ending the sessions of a deleted account failed", exception);
        }
        sessionLogin.logout(request, response);
        return ResponseEntity.noContent().build();
    }

    /** The account always comes from the session; other fields of the body are ignored. */
    @PutMapping("/account/avatar")
    AccountResponse chooseAvatar(@RequestBody JsonNode body) {
        if (body == null || !body.isObject() || !body.has("avatar")) {
            throw ApiException.validation("avatar", "REQUIRED");
        }
        JsonNode value = body.get("avatar");
        String avatar = null;
        if (!value.isNull()) {
            if (!value.isString() || !Account.AVATARS.contains(value.asString())) {
                throw ApiException.validation("avatar", "INVALID");
            }
            avatar = value.asString();
        }
        return AccountResponse.of(accountService.chooseAvatar(currentAccount.id(), avatar));
    }

    @PostMapping("/session")
    ResponseEntity<?> login(
            @RequestBody Credentials credentials,
            HttpServletRequest request,
            HttpServletResponse response) {
        HttpSession previous = request.getSession(false);
        LegacyPasswordProof.clear(previous);
        if (previous != null) previous.removeAttribute(IdentityMigration.SESSION_KEY);
        String email = credentials.email();
        String password = credentials.password();
        if (email == null
                || email.length() > MAX_EMAIL_LENGTH
                || Input.hasControlCharacters(email)) {
            // Never an account; do not keep state for it and do not call the authentication
            // manager.
            throw loginFailed();
        }
        // BCrypt only accepts 72 bytes; longer passwords can never be correct (see Credentials).
        // No password is checked, so the attempt is not counted.
        if (password == null
                || password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw loginFailed();
        }
        String ip = request.getRemoteAddr();
        long retryAfter = loginAttempts.tryAcquire(email, ip);
        if (retryAfter > 0) {
            return ApiException.tooManyAttempts().toResponse(retryAfter);
        }
        try {
            Authentication authentication = sessionLogin.login(email, password, request, response);
            loginAttempts.release(email, ip);
            Account account = currentAccount.get();
            if (identityEnabled
                    && !account.isLinked()
                    && authentication != null
                    && authentication.isAuthenticated()
                    && authentication.getPrincipal() instanceof AccountPrincipal principal
                    && account.getId().equals(principal.accountId())) {
                request.getSession()
                        .setAttribute(
                                LegacyPasswordProof.SESSION_KEY,
                                new LegacyPasswordProof(
                                        account.getId(), Instant.now().plusSeconds(120)));
            }
            return ResponseEntity.ok(AccountResponse.of(account));
        } catch (AuthenticationServiceException | DataAccessException exception) {
            // Not a wrong password (e.g. the database is down): do not count it, answer 500.
            loginAttempts.cancel(email, ip);
            // No cause attached: Spring Security would find the AuthenticationException in the
            // cause
            // chain and answer 401 instead.
            LOG.error("Authentication unavailable", exception);
            throw new IllegalStateException("Authentication is unavailable");
        } catch (AuthenticationException exception) {
            throw loginFailed();
        }
    }

    private static ApiException loginFailed() {
        return new ApiException(
                HttpStatus.UNAUTHORIZED, "LOGIN_FAILED", "Login failed.", List.of());
    }

    @GetMapping("/session")
    AccountResponse session() {
        return AccountResponse.of(currentAccount.get());
    }

    @DeleteMapping("/session")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request, HttpServletResponse response) {
        LegacyPasswordProof.clear(request.getSession(false));
        sessionLogin.logout(request, response);
    }

    /** Translates the service's domain errors into the contract's error codes. */
    @ExceptionHandler
    ResponseEntity<ApiError> handle(EmailAlreadyRegisteredException exception) {
        return ApiException.conflict(exception.getMessage()).toResponse();
    }

    @ExceptionHandler
    ResponseEntity<ApiError> handle(WrongPasswordException exception) {
        return ApiException.validation("password", "WRONG_PASSWORD").toResponse();
    }

    /**
     * Registration and login data; the e-mail is normalized on arrival. Validated only for
     * registration.
     */
    record Credentials(
            @NotBlank(message = "REQUIRED")
                    @Email(message = "INVALID_EMAIL")
                    @Size(max = MAX_EMAIL_LENGTH, message = "TOO_LONG")
                    String email,
            @NotEmpty(message = "REQUIRED")
                    @Size(min = MIN_PASSWORD_LENGTH, message = "TOO_SHORT")
                    @Size(max = MAX_PASSWORD_LENGTH, message = "TOO_LONG")
                    @MaxUtf8Bytes(MAX_PASSWORD_BYTES)
                    String password) {
        Credentials {
            email = Account.normalizeEmail(email);
        }
    }

    record PasswordConfirmation(
            @NotEmpty(message = "REQUIRED") @MaxUtf8Bytes(MAX_PASSWORD_BYTES) String password) {}

    record AccountResponse(String email, String avatar) {
        static AccountResponse of(Account account) {
            return new AccountResponse(account.getEmail(), account.getAvatar());
        }
    }
}
