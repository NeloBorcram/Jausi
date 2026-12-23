package at.jausi.account;

import static at.jausi.account.IdentityRoleMapperTest.CLIENT;
import static at.jausi.account.IdentityRoleMapperTest.ISSUER;
import static at.jausi.account.IdentityRoleMapperTest.clientRoles;
import static at.jausi.account.IdentityRoleMapperTest.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

class NormalViewRoleTest {
    private static final long ID = 42L;
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final LiveRoleSource live = mock(LiveRoleSource.class);
    private final CurrentRoles roles =
            new CurrentRoles(
                    current,
                    new IdentityRoleMapper(ISSUER, CLIENT),
                    live,
                    new PrivilegedAuthentication(Clock.systemUTC()));

    @AfterEach
    void clearContext() {
        RequestContextHolder.resetRequestAttributes();
        SecurityContextHolder.clearContext();
    }

    @Test
    void optDownSuppressesAllElevatedRolesBeforeCallingLiveSource() {
        authenticate(true);
        var request = new MockHttpServletRequest();
        new NormalView().enable(request.getSession(), ID);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        assertThat(roles.roles()).containsExactly(AppRole.USER);
        for (AppRole elevated :
                List.of(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR, AppRole.DEV)) {
            ApiException error = assertThrows(ApiException.class, () -> roles.requireAny(elevated));
            assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        }
        verifyNoInteractions(live);
    }

    @Test
    void serverOnlyRestoreCheckStillRequiresFreshIdentityAndActualLiveRoles() {
        LinkedOidcUser principal = authenticate(true);
        var request = new MockHttpServletRequest();
        new NormalView().enable(request.getSession(), ID);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.ADMIN));

        assertThat(roles.unsuppressedRoles())
                .containsExactlyInAnyOrder(AppRole.USER, AppRole.ADMIN);
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.USER));
        assertThat(roles.unsuppressedRoles()).containsExactly(AppRole.USER);
        authenticate(false);
        assertThat(roles.unsuppressedRoles()).containsExactly(AppRole.USER);
    }

    @Test
    void controllerDoesNotRestorePrivilegeWithoutActualElevatedRole() {
        authenticate(true);
        var request = new MockHttpServletRequest();
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        var controller = new NormalViewController(current, roles);
        var view = new NormalView();

        controller.change(new NormalViewController.ChangeRequest(true), request);
        assertThat(view.enabled(request.getSession(), ID)).isTrue();

        ApiException error =
                assertThrows(
                        ApiException.class,
                        () ->
                                controller.change(
                                        new NormalViewController.ChangeRequest(false), request));
        assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(view.enabled(request.getSession(), ID)).isTrue();
    }

    @Test
    void explicitRestoreRequiresActualElevatedRoleAndClearsOnlyCurrentSuppression() {
        LinkedOidcUser principal = authenticate(true);
        var request = new MockHttpServletRequest();
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        var controller = new NormalViewController(current, roles);
        var view = new NormalView();
        when(live.currentRoles(principal)).thenReturn(Set.of(AppRole.ADMIN));

        controller.change(new NormalViewController.ChangeRequest(true), request);
        assertThat(roles.roles()).containsExactly(AppRole.USER);
        controller.change(new NormalViewController.ChangeRequest(false), request);

        assertThat(view.enabled(request.getSession(), ID)).isFalse();
        assertThat(roles.roles()).containsExactlyInAnyOrder(AppRole.USER, AppRole.ADMIN);
    }

    private LinkedOidcUser authenticate(boolean freshMfa) {
        Map<String, Object> claims =
                new HashMap<>(clientRoles(List.of("OWNER", "ADMIN", "MODERATOR", "DEV")));
        if (freshMfa) {
            claims.put("acr", "2");
            claims.put("amr", List.of("otp"));
            claims.put("auth_time", Instant.now().getEpochSecond());
        }
        LinkedOidcUser principal = new LinkedOidcUser(user(claims), ID);
        Account account = new Account("rbac@example.org", null);
        ReflectionTestUtils.setField(account, "id", ID);
        account.linkIdentity(ISSUER, "subject-test");
        when(current.get()).thenReturn(account);
        SecurityContextHolder.getContext()
                .setAuthentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                                principal, null, List.of()));
        return principal;
    }
}
