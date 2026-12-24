package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.MapSession;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;

class PersonalSessionControllerTest {
    private static final long ACCOUNT = 42L;
    private static final String EMAIL = "member@example.org";
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String SUBJECT = "synthetic-subject";
    private final CurrentAccount current = mock(CurrentAccount.class);

    @SuppressWarnings("unchecked")
    private final FindByIndexNameSessionRepository<MapSession> sessions =
            mock(FindByIndexNameSessionRepository.class);

    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final PersonalSessionController controller =
            new PersonalSessionController(current, new PersonalSessionOverview(sessions));

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void requiresCurrentAuthenticatedAccountBeforeRepositoryAccess() {
        when(current.get()).thenThrow(new AuthenticationCredentialsNotFoundException("No session"));
        assertThatThrownBy(() -> controller.overview(request))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
        verifyNoInteractions(sessions);
        assertThat(request.getSession(false)).isNull();
    }

    @Test
    void exposesOnlyBoundUnexpiredLocalSessionsWithoutSessionCredentials() {
        Account account = account(false);
        var principal = legacy(ACCOUNT);
        authenticate(principal);
        when(current.get()).thenReturn(account);
        request.setSession(new MockHttpSession(null, "synthetic-current-session"));
        String id = request.getSession().getId();
        MapSession active = session(id, principal, 50);
        MapSession recent = session("other-own-session", principal, 10);
        MapSession deletedAccount = session("other-account-session", legacy(99), 5);
        MapSession expired = session("expired-session", principal, 8_000);
        MapSession unbound = new MapSession("no-authentication");
        when(sessions.findByPrincipalName(EMAIL))
                .thenReturn(
                        Map.of(
                                id,
                                active,
                                recent.getId(),
                                recent,
                                deletedAccount.getId(),
                                deletedAccount,
                                expired.getId(),
                                expired,
                                unbound.getId(),
                                unbound));
        var result = controller.overview(request);
        assertThat(result.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(result.getBody().sessions())
                .containsExactly(
                        new PersonalSessionOverview.Summary(true, active.getLastAccessedTime()),
                        new PersonalSessionOverview.Summary(false, recent.getLastAccessedTime()));
        assertThat(result.getBody().truncated()).isFalse();
        String json = JsonMapper.builder().build().writeValueAsString(result.getBody());
        assertThat(json)
                .doesNotContain(id, EMAIL, recent.getId(), "sessionId", "principal", "password");
    }

    @Test
    void linkedSessionRequiresMatchingAccountIssuerAndSubjectAndRejectsLegacy() {
        Account account = account(true);
        var principal = oidc(ACCOUNT, ISSUER, SUBJECT);
        authenticate(principal);
        when(current.get()).thenReturn(account);
        request.setSession(new MockHttpSession(null, "synthetic-current-session"));
        String id = request.getSession().getId();
        MapSession active = session(id, principal, 50);
        MapSession wrongIssuer =
                session("wrong-issuer", oidc(ACCOUNT, "https://other.example.org", SUBJECT), 10);
        MapSession wrongSubject =
                session("wrong-subject", oidc(ACCOUNT, ISSUER, "different-subject"), 10);
        MapSession wrongAccount = session("wrong-account", oidc(99, ISSUER, SUBJECT), 10);
        MapSession legacy = session("legacy", legacy(ACCOUNT), 10);
        when(sessions.findByPrincipalName(SUBJECT))
                .thenReturn(
                        Map.of(
                                id,
                                active,
                                wrongIssuer.getId(),
                                wrongIssuer,
                                wrongSubject.getId(),
                                wrongSubject,
                                wrongAccount.getId(),
                                wrongAccount,
                                legacy.getId(),
                                legacy));
        assertThat(controller.overview(request).getBody().sessions())
                .containsExactly(
                        new PersonalSessionOverview.Summary(true, active.getLastAccessedTime()));
    }

    @Test
    void limitsReturnedMetadataAndKeepsCurrentSessionFirst() {
        var principal = legacy(ACCOUNT);
        authenticate(principal);
        when(current.get()).thenReturn(account(false));
        request.setSession(new MockHttpSession(null, "synthetic-current-session"));
        String id = request.getSession().getId();
        Map<String, MapSession> records = new HashMap<>();
        records.put(id, session(id, principal, 100));
        List<Instant> expected = new ArrayList<>();
        expected.add(records.get(id).getLastAccessedTime());
        for (int i = 1; i <= 30; i++) {
            var other = session("test-" + i, principal, i);
            records.put(other.getId(), other);
            if (i <= 24) expected.add(other.getLastAccessedTime());
        }
        when(sessions.findByPrincipalName(EMAIL)).thenReturn(records);
        var result = controller.overview(request).getBody();
        assertThat(result.sessions()).hasSize(25);
        assertThat(result.sessions().getFirst().current()).isTrue();
        assertThat(result.sessions().stream().map(PersonalSessionOverview.Summary::lastActiveAt))
                .containsExactlyElementsOf(expected);
        assertThat(result.truncated()).isTrue();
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
