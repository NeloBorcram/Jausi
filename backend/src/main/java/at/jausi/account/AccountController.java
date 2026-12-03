package at.jausi.account;

import at.jausi.account.AccountService.EmailAlreadyRegisteredException;
import at.jausi.account.AccountService.WrongPasswordException;
import at.jausi.security.SessionLogin;
import at.jausi.web.ApiError;
import at.jausi.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** /api/account and /api/session per api/openapi.yaml (US-23, US-24, US-26). */
@RestController
@RequestMapping("/api")
class AccountController {
    private final AccountService accountService;
    private final CurrentAccount currentAccount;
    private final SessionLogin sessionLogin;

    AccountController(AccountService accountService, CurrentAccount currentAccount, SessionLogin sessionLogin) {
        this.accountService = accountService;
        this.currentAccount = currentAccount;
        this.sessionLogin = sessionLogin;
    }

    @PostMapping("/account")
    @ResponseStatus(HttpStatus.CREATED)
    AccountResponse register(@Valid @RequestBody Credentials credentials, HttpServletRequest request,
            HttpServletResponse response) {
        Account account = accountService.register(credentials.email(), credentials.password());
        sessionLogin.login(account.getEmail(), credentials.password(), request, response);
        return new AccountResponse(account.getEmail());
    }

    @DeleteMapping("/account")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@Valid @RequestBody PasswordConfirmation confirmation, HttpServletRequest request,
            HttpServletResponse response) {
        accountService.delete(currentAccount.get(), confirmation.password());
        sessionLogin.logout(request, response);
    }

    @PostMapping("/session")
    AccountResponse login(@RequestBody Credentials credentials, HttpServletRequest request,
            HttpServletResponse response) {
        try {
            return new AccountResponse(
                sessionLogin.login(credentials.email(), credentials.password(), request, response).getName());
        } catch (AuthenticationException exception) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_FAILED", "Login failed.", List.of());
        }
    }

    @GetMapping("/session")
    AccountResponse session() {
        return new AccountResponse(currentAccount.get().getEmail());
    }

    @DeleteMapping("/session")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request, HttpServletResponse response) {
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

    /** Registration and login data; the e-mail is normalized on arrival. Validated only for registration. */
    record Credentials(
        @NotBlank(message = "REQUIRED") @Email(message = "INVALID_EMAIL") String email,
        @NotEmpty(message = "REQUIRED") @Size(min = 8, message = "TOO_SHORT") String password) {
        Credentials {
            email = Account.normalizeEmail(email);
        }
    }

    record PasswordConfirmation(@NotEmpty(message = "REQUIRED") String password) {
    }

    record AccountResponse(String email) {
    }
}
