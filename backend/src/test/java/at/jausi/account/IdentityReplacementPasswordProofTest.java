package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.security.LoginAttempts;
import at.jausi.security.SessionLogin;
import at.jausi.web.ApiException;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;

/** Only a fresh successful legacy password login can issue a replacement proof. */
class IdentityReplacementPasswordProofTest {
    private static final long ACCOUNT_ID = 42L;
    private static final String EMAIL = "old@test.invalid";
    private static final String PASSWORD = "test-password";

    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private final SessionLogin login = mock(SessionLogin.class);
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final AccountController controller =
            new AccountController(
                    mock(AccountService.class), current, login, mock(LoginAttempts.class));

    @Test
    void successfulPasswordLoginIssuesProofBoundToTheAccount() {
        ReflectionTestUtils.setField(controller, "identityEnabled", true);
        Account account = new Account(EMAIL, "test-hash");
        ReflectionTestUtils.setField(account, "id", ACCOUNT_ID);
        when(current.get()).thenReturn(account);
        AccountPrincipal principal =
                new AccountPrincipal(ACCOUNT_ID, EMAIL, "test-hash", List.of());
        when(login.login(EMAIL, PASSWORD, request, response))
                .thenReturn(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));

        controller.login(new AccountController.Credentials(EMAIL, PASSWORD), request, response);

        LegacyPasswordProof proof =
                (LegacyPasswordProof)
                        request.getSession().getAttribute(LegacyPasswordProof.SESSION_KEY);
        assertTrue(proof.isValidFor(ACCOUNT_ID));
    }

    @Test
    void failedPasswordCheckCannotRetainEarlierProof() {
        ReflectionTestUtils.setField(controller, "identityEnabled", true);
        request.getSession()
                .setAttribute(
                        LegacyPasswordProof.SESSION_KEY,
                        new LegacyPasswordProof(ACCOUNT_ID, Instant.now().plusSeconds(120)));
        when(login.login(EMAIL, PASSWORD, request, response))
                .thenThrow(new BadCredentialsException("test failure"));

        assertThrows(
                ApiException.class,
                () ->
                        controller.login(
                                new AccountController.Credentials(EMAIL, PASSWORD),
                                request,
                                response));

        assertNull(request.getSession().getAttribute(LegacyPasswordProof.SESSION_KEY));
    }
}
