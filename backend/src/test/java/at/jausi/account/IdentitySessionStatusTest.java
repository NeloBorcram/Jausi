package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Strict session enforcement is opt-in until a genuine authoritative status source is proven. */
class IdentitySessionStatusTest {
    private static final long ID = 42L;
    private static final String EMAIL = "session@example.org";
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String SUBJECT = "subject-a";
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final IdentitySessionStatus status = mock(IdentitySessionStatus.class);
    private final AdminActionLedgerRepository ledger = mock(AdminActionLedgerRepository.class);
    private final CurrentAccount current = new CurrentAccount(accounts, status, ledger);

    @BeforeEach
    void allowAccountUnlessPending() {
        when(ledger.hasPendingAccessChange(ID)).thenReturn(false);
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void existingIdentityProfileCanRunWithoutStatusGateUntilCutoverApproval() {
        configure(false);
        Account linked = linkedAccount(ID, ISSUER, SUBJECT);
        when(accounts.findById(ID)).thenReturn(Optional.of(linked));
        authenticate(oidc(Map.of("sid", "test-session"), null));
        assertThat(current.get()).isSameAs(linked);
        verifyNoInteractions(status, ledger);
    }

    @Test
    void strictModeChecksCurrentIdentitySessionAgainForEveryRequest() {
        configure(true);
        Account linked = linkedAccount(ID, ISSUER, SUBJECT);
        when(accounts.findById(ID)).thenReturn(Optional.of(linked));
        LinkedOidcUser user = oidc(Map.of("sid", "test-session"), null);
        authenticate(user);
        when(status.isActive(user)).thenReturn(true, false);

        assertThat(current.get()).isSameAs(linked);
        assertUnauthorized();
    }

    @Test
    void strictModeFailsClosedIfProviderCannotConfirmSession() {
        configure(true);
        when(accounts.findById(ID)).thenReturn(Optional.of(linkedAccount(ID, ISSUER, SUBJECT)));
        LinkedOidcUser user = oidc(Map.of("sid", "test-session"), null);
        authenticate(user);
        when(status.isActive(user)).thenThrow(new IllegalStateException("test provider outage"));
        assertUnauthorized();
    }

    @Test
    void strictModeRejectsSidMissingFromIdTokenEvenIfUserInfoSuppliesOne() {
        configure(true);
        when(accounts.findById(ID)).thenReturn(Optional.of(linkedAccount(ID, ISSUER, SUBJECT)));
        LinkedOidcUser user =
                oidc(Map.of(), new OidcUserInfo(Map.of("sub", SUBJECT, "sid", "spoofed-session")));
        authenticate(user);
        when(status.isActive(user)).thenReturn(true);
        assertUnauthorized();
        verifyNoInteractions(status);
    }

    @Test
    void serverBindingStillRejectsDeletedAndRecreatedAccountOrDifferentIdentity() {
        configure(true);
        LinkedOidcUser user = oidc(Map.of("sid", "test-session"), null);
        authenticate(user);
        when(status.isActive(user)).thenReturn(true);
        when(accounts.findById(ID)).thenReturn(Optional.empty());
        assertUnauthorized();
        when(accounts.findById(ID)).thenReturn(Optional.of(linkedAccount(ID, ISSUER, "subject-b")));
        assertUnauthorized();
        when(accounts.findById(ID))
                .thenReturn(Optional.of(linkedAccount(ID, "https://other.example.org", SUBJECT)));
        assertUnauthorized();
        verifyNoInteractions(status, ledger);
    }

    @Test
    void legacySessionStillUsesExistingAccountBindingWithoutConsultingProvider() {
        configure(true);
        Account legacy = new Account(EMAIL, "test-hash");
        ReflectionTestUtils.setField(legacy, "id", ID);
        when(accounts.findByEmail(EMAIL)).thenReturn(Optional.of(legacy));
        AccountPrincipal principal =
                new AccountPrincipal(
                        ID, EMAIL, "test-hash", List.of(new SimpleGrantedAuthority("ROLE_USER")));
        authenticate(principal);
        assertThat(current.get()).isSameAs(legacy);
        verifyNoInteractions(status, ledger);
    }

    @Test
    void pendingOperationVetoIsRecheckedForEveryLinkedRequest() {
        configure(true);
        Account linked = linkedAccount(ID, ISSUER, SUBJECT);
        when(accounts.findById(ID)).thenReturn(Optional.of(linked));
        LinkedOidcUser user = oidc(Map.of("sid", "test-session"), null);
        authenticate(user);
        when(status.isActive(user)).thenReturn(true);
        when(ledger.hasPendingAccessChange(ID)).thenReturn(false, true, false);

        assertThat(current.get()).isSameAs(linked);
        assertUnauthorized();
        assertThat(current.get()).isSameAs(linked);
        verify(ledger, times(3)).hasPendingAccessChange(ID);
    }

    @Test
    void pendingLedgerFailureCannotBeMistakenForNoPendingOperation() {
        configure(true);
        when(accounts.findById(ID)).thenReturn(Optional.of(linkedAccount(ID, ISSUER, SUBJECT)));
        LinkedOidcUser user = oidc(Map.of("sid", "test-session"), null);
        authenticate(user);
        when(status.isActive(user)).thenReturn(true);
        when(ledger.hasPendingAccessChange(ID))
                .thenThrow(new IllegalStateException("test ledger outage"));

        assertUnauthorized();
        verify(ledger).hasPendingAccessChange(ID);
    }

    @Test
    void nullPendingAccessChangeResponseIsNotAnAuthoritativeNegative() {
        configure(true);
        when(accounts.findById(ID)).thenReturn(Optional.of(linkedAccount(ID, ISSUER, SUBJECT)));
        LinkedOidcUser user = oidc(Map.of("sid", "test-session"), null);
        authenticate(user);
        when(status.isActive(user)).thenReturn(true);
        when(ledger.hasPendingAccessChange(ID)).thenReturn(null);

        assertUnauthorized();
        verify(ledger).hasPendingAccessChange(ID);
    }

    @Test
    void defaultStatusSourceCannotAuthorizeAnIdentitySession() {
        assertThat(
                        new FailClosedIdentitySessionStatus()
                                .isActive(oidc(Map.of("sid", "test-session"), null)))
                .isFalse();
    }

    private void configure(boolean strict) {
        ReflectionTestUtils.setField(current, "identityEnabled", true);
        ReflectionTestUtils.setField(current, "strictSessionValidation", strict);
    }

    private void authenticate(Object principal) {
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));
    }

    private void assertUnauthorized() {
        assertThatThrownBy(current::get)
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
    }

    private static Account linkedAccount(long id, String issuer, String subject) {
        Account account = new Account(EMAIL, null);
        ReflectionTestUtils.setField(account, "id", id);
        account.linkIdentity(issuer, subject);
        return account;
    }

    private static LinkedOidcUser oidc(Map<String, Object> extra, OidcUserInfo info) {
        Map<String, Object> claims =
                new HashMap<>(
                        Map.of(
                                "iss",
                                ISSUER,
                                "sub",
                                SUBJECT,
                                "aud",
                                List.of("jausi"),
                                "email",
                                EMAIL,
                                "email_verified",
                                true));
        claims.putAll(extra);
        Instant now = Instant.now();
        OidcIdToken token = new OidcIdToken("test-token", now, now.plusSeconds(300), claims);
        return new LinkedOidcUser(
                new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token, info),
                ID);
    }
}
