package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.MapSession;
import org.springframework.test.util.ReflectionTestUtils;

class PersonalSessionRevocationTest {
    private static final long ACCOUNT = 42L;
    private static final String EMAIL = "member@example.org";
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String SUBJECT = "synthetic-subject";
    private static final String CURRENT = "current-session";

    @SuppressWarnings("unchecked")
    private final FindByIndexNameSessionRepository<MapSession> sessions =
            mock(FindByIndexNameSessionRepository.class);

    private final PersonalSessionRevocation revocation = new PersonalSessionRevocation(sessions);
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void requiresAnExistingCurrentSessionAndMatchingAuthenticatedAccount() {
        authenticate(legacy(ACCOUNT));
        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class);
        assertThat(request.getSession(false)).isNull();
        verifyNoInteractions(sessions);

        request.setSession(new MockHttpSession(null, CURRENT));
        authenticate(legacy(99));
        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(sessions);
    }

    @Test
    void requiresCurrentSessionInStoreToStillBelongToAccount() {
        var principal = legacy(ACCOUNT);
        authenticate(principal);
        request.setSession(new MockHttpSession(null, CURRENT));
        when(sessions.findById(CURRENT)).thenReturn(session(CURRENT, legacy(99), 5));
        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class);
        verify(sessions, never()).findByPrincipalName(anyString());
        verify(sessions, never()).deleteById(anyString());
    }

    @Test
    void confirmsOnlyOwnOtherUnexpiredLocalSessionsAndPreservesCurrent() {
        var principal = legacy(ACCOUNT);
        var current = establish(principal);
        var own = session("other-own-session", principal, 50);
        var foreign = session("foreign-session", legacy(99), 50);
        var expired = session("expired-session", principal, 8_000);
        var unbound = new MapSession("no-authentication");
        when(sessions.findByPrincipalName(EMAIL))
                .thenReturn(
                        Map.of(
                                CURRENT,
                                current,
                                own.getId(),
                                own,
                                foreign.getId(),
                                foreign,
                                expired.getId(),
                                expired,
                                unbound.getId(),
                                unbound));
        when(sessions.findById(own.getId())).thenReturn(own, (MapSession) null);

        assertThat(revocation.revokeOthers(account(false), request)).isEqualTo(1);
        verify(sessions).deleteById(own.getId());
        verify(sessions, never()).deleteById(CURRENT);
        verify(sessions, never()).deleteById(foreign.getId());
        verify(sessions, never()).deleteById(expired.getId());
        verify(sessions, never()).deleteById(unbound.getId());
    }

    @Test
    void linkedTargetsRequireExactIssuerSubjectAndAccount() {
        var principal = oidc(ACCOUNT, ISSUER, SUBJECT);
        var current = establish(principal);
        var own = session("own", principal, 50);
        var wrongIssuer =
                session("wrong-issuer", oidc(ACCOUNT, "https://other.example.org", SUBJECT), 10);
        var wrongSubject = session("wrong-subject", oidc(ACCOUNT, ISSUER, "another-subject"), 10);
        var wrongAccount = session("wrong-account", oidc(99, ISSUER, SUBJECT), 10);
        var legacy = session("legacy", legacy(ACCOUNT), 10);
        when(sessions.findByPrincipalName(SUBJECT))
                .thenReturn(
                        Map.of(
                                CURRENT,
                                current,
                                own.getId(),
                                own,
                                wrongIssuer.getId(),
                                wrongIssuer,
                                wrongSubject.getId(),
                                wrongSubject,
                                wrongAccount.getId(),
                                wrongAccount,
                                legacy.getId(),
                                legacy));
        when(sessions.findById(own.getId())).thenReturn(own, (MapSession) null);

        assertThat(revocation.revokeOthers(account(true), request)).isEqualTo(1);
        verify(sessions).deleteById(own.getId());
        verify(sessions, never()).deleteById(CURRENT);
        verify(sessions, never()).deleteById(wrongIssuer.getId());
        verify(sessions, never()).deleteById(wrongSubject.getId());
        verify(sessions, never()).deleteById(wrongAccount.getId());
        verify(sessions, never()).deleteById(legacy.getId());
    }

    @Test
    void freshlyChangedBindingCannotBeDeletedFromStaleIndex() {
        var principal = legacy(ACCOUNT);
        var current = establish(principal);
        var own = session("other-own-session", principal, 50);
        when(sessions.findByPrincipalName(EMAIL))
                .thenReturn(Map.of(CURRENT, current, own.getId(), own));
        when(sessions.findById(own.getId())).thenReturn(session(own.getId(), legacy(99), 5));

        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageNotContaining(own.getId());
        verify(sessions, never()).deleteById(anyString());
    }

    @Test
    void disappearedTargetDoesNotCountAsConfirmedDeletion() {
        var principal = legacy(ACCOUNT);
        var current = establish(principal);
        var own = session("stale-index-session", principal, 50);
        when(sessions.findByPrincipalName(EMAIL))
                .thenReturn(Map.of(CURRENT, current, own.getId(), own));

        assertThat(revocation.revokeOthers(account(false), request)).isZero();
        verify(sessions, never()).deleteById(anyString());
    }

    @Test
    void refusesToPartiallyProcessAnOversizedSnapshot() {
        var principal = legacy(ACCOUNT);
        var current = establish(principal);
        Map<String, MapSession> records = new HashMap<>();
        records.put(CURRENT, current);
        for (int i = 0; i < 101; i++) {
            var candidate = session("stored-" + i, principal, 50);
            records.put(candidate.getId(), candidate);
        }
        when(sessions.findByPrincipalName(EMAIL)).thenReturn(records);

        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class);
        verify(sessions, never()).deleteById(anyString());
    }

    @Test
    void aStillPresentSessionAfterDeleteIsUnconfirmedNotSuccess() {
        var principal = legacy(ACCOUNT);
        var current = establish(principal);
        var own = session("other-own-session", principal, 50);
        when(sessions.findByPrincipalName(EMAIL))
                .thenReturn(Map.of(CURRENT, current, own.getId(), own));
        when(sessions.findById(own.getId())).thenReturn(own);

        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageNotContaining(own.getId());
        verify(sessions).deleteById(own.getId());
        verify(sessions, never()).deleteById(CURRENT);
    }

    @Test
    void repositoryFailureDoesNotLeakDetailsOrClaimSuccess() {
        var principal = legacy(ACCOUNT);
        establish(principal);
        when(sessions.findByPrincipalName(EMAIL))
                .thenThrow(new IllegalArgumentException("private-session-data"));

        assertThatThrownBy(() -> revocation.revokeOthers(account(false), request))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageNotContaining("private-session-data")
                .hasNoCause();
        verify(sessions, never()).deleteById(anyString());
    }

    private MapSession establish(Object principal) {
        authenticate(principal);
        request.setSession(new MockHttpSession(null, CURRENT));
        var current = session(CURRENT, principal, 5);
        when(sessions.findById(CURRENT)).thenReturn(current);
        return current;
    }

    private static Account account(boolean linked) {
        Account result = new Account(EMAIL, "test-hash");
        ReflectionTestUtils.setField(result, "id", ACCOUNT);
        if (linked) result.linkIdentity(ISSUER, SUBJECT);
        return result;
    }

    private static AccountPrincipal legacy(long id) {
        return new AccountPrincipal(
                id, EMAIL, "test-hash", List.of(new SimpleGrantedAuthority("ROLE_USER")));
    }

    private static LinkedOidcUser oidc(long id, String issuer, String subject) {
        Instant now = Instant.now();
        var token =
                new OidcIdToken(
                        "synthetic-token",
                        now,
                        now.plusSeconds(300),
                        Map.of(
                                "iss",
                                issuer,
                                "sub",
                                subject,
                                "aud",
                                List.of("jausi"),
                                "email",
                                EMAIL));
        return new LinkedOidcUser(
                new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token), id);
    }

    private static void authenticate(Object principal) {
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));
    }

    private static MapSession session(String id, Object principal, long age) {
        MapSession result = new MapSession(id);
        result.setMaxInactiveInterval(Duration.ofHours(1));
        result.setLastAccessedTime(Instant.now().minusSeconds(age));
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of()));
        result.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return result;
    }
}
