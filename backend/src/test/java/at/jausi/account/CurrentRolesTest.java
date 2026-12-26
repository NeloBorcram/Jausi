package at.jausi.account;

import static at.jausi.account.IdentityRoleMapperTest.CLIENT;
import static at.jausi.account.IdentityRoleMapperTest.ISSUER;
import static at.jausi.account.IdentityRoleMapperTest.clientRoles;
import static at.jausi.account.IdentityRoleMapperTest.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.web.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

/** Live authorization is the intersection of token roles, recent MFA and current IdP roles. */
class CurrentRolesTest {
    private static final long ACCOUNT_ID = 42L;
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final LiveRoleSource live = mock(LiveRoleSource.class);
    private final CurrentRoles roles =
            new CurrentRoles(
                    current,
                    new IdentityRoleMapper(ISSUER, CLIENT),
                    live,
                    new PrivilegedAuthentication(Clock.systemUTC()));

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void legacySessionCannotBecomeAdminEvenWithAnInjectedFrameworkAuthority() {
        Account legacy = new Account("rbac@example.org", "test-hash");
        ReflectionTestUtils.setField(legacy, "id", ACCOUNT_ID);
        when(current.get()).thenReturn(legacy);
        List<SimpleGrantedAuthority> asserted = List.of(new SimpleGrantedAuthority("ROLE_ADMIN"));
        AccountPrincipal principal =
                new AccountPrincipal(ACCOUNT_ID, legacy.getEmail(), "test-hash", asserted);
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, asserted));

        assertThat(roles.roles()).containsExactly(AppRole.USER);
        assertForbidden(AppRole.ADMIN);
        verifyNoInteractions(live);
    }

    @Test
    void devCannotPerformAnAdministrativeAction() {
        LinkedOidcUser principal = authenticate(List.of("DEV"), true);
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.DEV));

        assertThat(roles.roles()).containsExactlyInAnyOrder(AppRole.USER, AppRole.DEV);
        assertForbidden(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR);
    }

    @Test
    void verifiedAdminLosesPrivilegeImmediatelyWhenAuthoritativeRoleIsRemoved() {
        LinkedOidcUser principal = authenticate(List.of("ADMIN"), true);
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.ADMIN));
        assertThat(roles.roles()).contains(AppRole.ADMIN);
        roles.requireAny(AppRole.ADMIN);

        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.USER));
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        assertForbidden(AppRole.ADMIN);
    }

    @Test
    void unavailableRoleSourceAndMissingRecentMfaBothFailClosed() {
        LinkedOidcUser principal = authenticate(List.of("OWNER"), true);
        when(live.currentRoles(principal)).thenThrow(new IllegalStateException("test outage"));
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        assertForbidden(AppRole.OWNER);

        principal = authenticate(List.of("OWNER"), false);
        doReturn(Set.of(AppRole.OWNER)).when(live).currentRoles(principal);
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        assertForbidden(AppRole.OWNER);
    }

    @Test
    void newlyGrantedRoleDoesNotTakeEffectWithoutNewOidcAuthentication() {
        LinkedOidcUser principal = authenticate(List.of("USER"), true);
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.ADMIN));
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        assertForbidden(AppRole.ADMIN);
    }

    @Test
    void exemptionOnlyAppliesToAnAssertedAndLiveOwner() {
        ReflectionTestUtils.setField(roles, "ownerExemptSubject", "subject-test");
        LinkedOidcUser principal = authenticate(List.of("OWNER", "ADMIN"), false);
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.OWNER, AppRole.ADMIN));
        assertThat(roles.roles()).containsExactlyInAnyOrder(AppRole.USER, AppRole.OWNER);
        ReflectionTestUtils.setField(roles, "ownerExemptSubject", "another-owner");
        assertForbidden(AppRole.OWNER);
        ReflectionTestUtils.setField(roles, "ownerExemptSubject", "subject-test");
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.ADMIN));
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        when(live.currentRoles(principal)).thenThrow(new IllegalStateException());
        assertForbidden(AppRole.OWNER);
    }

    @Test
    void exemptionNeverPromotesAnAdminEvenIfLiveOwnerWasAdded() {
        ReflectionTestUtils.setField(roles, "ownerExemptSubject", "subject-test");
        LinkedOidcUser principal = authenticate(List.of("ADMIN"), false);
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.OWNER, AppRole.ADMIN));
        assertThat(roles.roles()).containsExactly(AppRole.USER);
    }

    @Test
    void v0DelegationOnlyAllowsLiveVerifiedHostedRolesAndNeverSensitiveActions() {
        String issuer = "https://auth-staging.jausi.at/realms/jausi";
        KeycloakSessionClient keycloak = mock(KeycloakSessionClient.class);
        var status = new KeycloakIdentitySessionStatus(issuer, "jausi", keycloak);
        var delegation =
                new CurrentRoles(
                        current,
                        new IdentityRoleMapper(issuer, "jausi"),
                        new KeycloakLiveRoleSource(status, issuer, "jausi", keycloak),
                        new PrivilegedAuthentication(Clock.systemUTC()));
        Account linked = new Account("rbac@example.org", null);
        ReflectionTestUtils.setField(linked, "id", ACCOUNT_ID);
        linked.linkIdentity(issuer, "subject-test");
        when(current.get()).thenReturn(linked);
        when(keycloak.userEnabled("subject-test")).thenReturn(true);
        when(keycloak.clientSessionActive("subject-test", "session-test", "jausi"))
                .thenReturn(true);
        when(keycloak.clientRoles("subject-test", "jausi"))
                .thenReturn(Set.of(AppRole.ADMIN, AppRole.OWNER, AppRole.MODERATOR));
        Map<String, Object> claims =
                new HashMap<>(
                        Map.of(
                                "iss",
                                issuer,
                                "aud",
                                List.of("jausi"),
                                "sid",
                                "session-test",
                                "resource_access",
                                Map.of(
                                        "jausi",
                                        Map.of("roles", List.of("ADMIN", "OWNER", "DEV")))));
        setPrincipal(claims);

        // Default mode cannot grant a non-MFA administrative role.
        assertThat(delegation.roles()).containsExactly(AppRole.USER);
        ReflectionTestUtils.setField(delegation, "delegatedAdminMode", "true");
        ReflectionTestUtils.setField(delegation, "strictSessionValidation", "true");
        assertThat(delegation.roles()).containsExactlyInAnyOrder(AppRole.USER, AppRole.ADMIN);
        assertThat(delegation.sensitiveRoles()).containsExactly(AppRole.USER);
        var runtime =
                new StagingAdminActionsConfiguration.Runtime(
                        mock(StagingAdminCommand.class), mock(StagingAdminCommand.class));
        var permissions =
                new RolePermissionsController(delegation, true, true, true, runtime).permissions();
        assertThat(permissions.adminConsole()).isTrue();
        assertThat(permissions.adminUsers()).isTrue();
        assertThat(permissions.adminActions()).isFalse();
        assertThat(permissions.adminRoles()).isFalse();

        // Strict validation, verified email and current live session are indispensable.
        ReflectionTestUtils.setField(delegation, "strictSessionValidation", "false");
        assertThat(delegation.roles()).containsExactly(AppRole.USER);
        ReflectionTestUtils.setField(delegation, "strictSessionValidation", "true");
        claims.put("email_verified", false);
        setPrincipal(claims);
        assertThat(delegation.roles()).containsExactly(AppRole.USER);
        claims.put("email_verified", true);
        setPrincipal(claims);
        when(keycloak.clientSessionActive("subject-test", "session-test", "jausi"))
                .thenReturn(false);
        assertThat(delegation.roles()).containsExactly(AppRole.USER);
    }

    private static void setPrincipal(Map<String, Object> claims) {
        LinkedOidcUser principal = new LinkedOidcUser(user(claims), ACCOUNT_ID);
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));
    }

    private LinkedOidcUser authenticate(List<String> assertedRoles, boolean mfa) {
        Map<String, Object> claims = new HashMap<>(clientRoles(assertedRoles));
        if (mfa) {
            claims.put("acr", "2");
            claims.put("amr", List.of("otp"));
            claims.put("auth_time", Instant.now().getEpochSecond());
        }
        LinkedOidcUser principal = new LinkedOidcUser(user(claims), ACCOUNT_ID);
        Account linked = new Account("rbac@example.org", null);
        ReflectionTestUtils.setField(linked, "id", ACCOUNT_ID);
        linked.linkIdentity(ISSUER, "subject-test");
        when(current.get()).thenReturn(linked);
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));
        return principal;
    }

    private void assertForbidden(AppRole... allowed) {
        ApiException error = assertThrows(ApiException.class, () -> roles.requireAny(allowed));
        assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }
}
