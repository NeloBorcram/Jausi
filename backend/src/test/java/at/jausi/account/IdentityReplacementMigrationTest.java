package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.web.ApiException;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;

/** The replacement intent must be bound to fresh password proof and to the same legacy session. */
class IdentityReplacementMigrationTest {
    private static final long ACCOUNT_ID = 42L;
    private static final String OLD_EMAIL = "old@test.invalid";
    private static final String NEW_EMAIL = "verified@example.org";

    private final CurrentAccount current = mock(CurrentAccount.class);
    private final IdentityController controller = new IdentityController(true, current);
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void explicitReplacementRequiresFreshPasswordProofEvenInAnAuthenticatedLegacySession() {
        authenticateLegacyAccount();

        assertForbidden();
        assertNull(request.getSession().getAttribute(IdentityMigration.SESSION_KEY));
    }

    @Test
    void expiredPasswordProofCannotStartReplacement() {
        authenticateLegacyAccount();
        setProof(ACCOUNT_ID, Instant.now().minusSeconds(1));

        assertForbidden();
        assertNull(request.getSession().getAttribute(IdentityMigration.SESSION_KEY));
    }

    @Test
    void passwordProofFromAnotherAccountCannotStartReplacement() {
        authenticateLegacyAccount();
        setProof(ACCOUNT_ID + 1, Instant.now().plusSeconds(120));

        assertForbidden();
        assertNull(request.getSession().getAttribute(IdentityMigration.SESSION_KEY));
    }

    @Test
    void validFreshProofIsConsumedAndNormalizedReplacementBoundToMigration() {
        authenticateLegacyAccount();
        setProof(ACCOUNT_ID, Instant.now().plusSeconds(120));

        controller.migrate(
                new IdentityController.MigrationRequest("  VERIFIED@example.org "), request);

        IdentityMigration marker =
                (IdentityMigration)
                        request.getSession().getAttribute(IdentityMigration.SESSION_KEY);
        assertEquals(ACCOUNT_ID, marker.accountId());
        assertEquals(NEW_EMAIL, marker.replacementEmail());
        assertTrue(marker.isValidFor(ACCOUNT_ID));
        assertNull(request.getSession().getAttribute(LegacyPasswordProof.SESSION_KEY));

        assertForbidden();
    }

    @Test
    void malformedReplacementAddressIsRejectedBeforeMigration() {
        authenticateLegacyAccount();
        setProof(ACCOUNT_ID, Instant.now().plusSeconds(120));

        ApiException denied =
                assertThrows(
                        ApiException.class,
                        () ->
                                controller.migrate(
                                        new IdentityController.MigrationRequest("not-an-email"),
                                        request));
        assertEquals(HttpStatus.BAD_REQUEST, denied.toResponse().getStatusCode());
        assertNull(request.getSession().getAttribute(IdentityMigration.SESSION_KEY));
    }

    @Test
    void noBodySameEmailMigrationRemainsAvailableToAuthenticatedLegacySessions() {
        authenticateLegacyAccount();

        controller.migrate(null, request);

        IdentityMigration marker =
                (IdentityMigration)
                        request.getSession().getAttribute(IdentityMigration.SESSION_KEY);
        assertEquals(ACCOUNT_ID, marker.accountId());
        assertNull(marker.replacementEmail());
    }

    @Test
    void callbackConsumesBoundReplacementIntentOnlyOnce() {
        authenticateLegacyAccount();
        setMigration(ACCOUNT_ID, Instant.now().plusSeconds(120));
        IdentityUserService userService =
                new IdentityUserService(mock(IdentityAccountService.class), request);

        IdentityMigration consumed =
                ReflectionTestUtils.invokeMethod(userService, "consumeMigration");

        assertEquals(NEW_EMAIL, consumed.replacementEmail());
        assertEquals(ACCOUNT_ID, consumed.accountId());
        assertNull(request.getSession().getAttribute(IdentityMigration.SESSION_KEY));
        assertNull(ReflectionTestUtils.invokeMethod(userService, "consumeMigration"));
    }

    @Test
    void expiredReplacementIntentFailsClosedAtCallback() {
        authenticateLegacyAccount();
        setMigration(ACCOUNT_ID, Instant.now().minusSeconds(1));
        assertCallbackDenied();
    }

    @Test
    void replacementIntentForDifferentLegacyAccountFailsClosedAtCallback() {
        authenticateLegacyAccount();
        setMigration(ACCOUNT_ID + 1, Instant.now().plusSeconds(120));
        assertCallbackDenied();
    }

    private void authenticateLegacyAccount() {
        Account legacy = new Account(OLD_EMAIL, "test-hash");
        ReflectionTestUtils.setField(legacy, "id", ACCOUNT_ID);
        when(current.get()).thenReturn(legacy);
        AccountPrincipal principal =
                new AccountPrincipal(ACCOUNT_ID, OLD_EMAIL, "test-hash", List.of());
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));
    }

    private void assertForbidden() {
        ApiException denied =
                assertThrows(
                        ApiException.class,
                        () ->
                                controller.migrate(
                                        new IdentityController.MigrationRequest(NEW_EMAIL),
                                        request));
        assertEquals(HttpStatus.FORBIDDEN, denied.toResponse().getStatusCode());
    }

    private void setProof(long id, Instant expiry) {
        request.getSession()
                .setAttribute(LegacyPasswordProof.SESSION_KEY, new LegacyPasswordProof(id, expiry));
    }

    private void setMigration(long id, Instant expiry) {
        request.getSession()
                .setAttribute(
                        IdentityMigration.SESSION_KEY,
                        new IdentityMigration(id, expiry, NEW_EMAIL));
    }

    private void assertCallbackDenied() {
        IdentityUserService userService =
                new IdentityUserService(mock(IdentityAccountService.class), request);
        assertThrows(
                OAuth2AuthenticationException.class,
                () -> ReflectionTestUtils.invokeMethod(userService, "consumeMigration"));
        assertNull(request.getSession().getAttribute(IdentityMigration.SESSION_KEY));
    }
}
