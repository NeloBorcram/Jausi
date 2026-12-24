package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.audit.AuditAction;
import at.jausi.audit.AuditOutcome;
import at.jausi.audit.AuditService;
import at.jausi.web.ApiException;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.http.HttpStatus;

import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** Directory acceptance: disabled by default, effective roles only and a minimal response. */
class AdminUserDirectoryControllerTest {
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final AdminUserDirectory directory = mock(AdminUserDirectory.class);
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final AuditService audit = mock(AuditService.class);
    private final JsonMapper json = JsonMapper.builder().build();

    @BeforeEach
    void configureRoleGuard() {
        when(current.id()).thenReturn(17L);
        doCallRealMethod()
                .when(roles)
                .requireAny(org.mockito.ArgumentMatchers.any(AppRole[].class));
    }

    @Test
    void flagOffDeniesEvenOwnerBeforeDirectoryAccess() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, false);

        var failure = assertThrows(ApiException.class, () -> controller.users("test", 25));
        assertThat(failure.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        verifyNoInteractions(directory, audit);
    }

    @Test
    void ordinaryDeveloperAndModeratorRolesDoNotAuthorizeDirectoryAccess() {
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, true);
        for (var effective :
                List.of(
                        Set.of(AppRole.USER),
                        Set.of(AppRole.USER, AppRole.DEV),
                        Set.of(AppRole.USER, AppRole.MODERATOR),
                        Set.of(AppRole.USER, AppRole.DEV, AppRole.MODERATOR))) {
            when(roles.roles()).thenReturn(effective);
            var failure = assertThrows(ApiException.class, () -> controller.users("test", 25));
            assertThat(failure.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        }
        verifyNoInteractions(directory, audit);
    }

    @Test
    void ownerAndAdminCanSearchUsingTrimmedTextAndBoundedLimit() {
        var expected = new AdminUserDirectory.Result(List.of(), false);
        when(directory.search("Test", 25)).thenReturn(expected);
        when(directory.search("Test", 50)).thenReturn(expected);
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, true);

        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        assertThat(controller.users("  Test  ", 25)).isEqualTo(expected);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        assertThat(controller.users("Test", 50)).isEqualTo(expected);

        var ordered = inOrder(directory, audit);
        ordered.verify(directory).search("Test", 25);
        ordered.verify(audit)
                .append(17L, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
        ordered.verify(directory).search("Test", 50);
        ordered.verify(audit)
                .append(17L, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
        ordered.verifyNoMoreInteractions();
    }

    @Test
    void invalidSearchCannotTurnIntoUnboundedEnumeration() {
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, true);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));

        for (String invalid : List.of("", " ", "a", "x".repeat(255))) {
            var failure = assertThrows(ApiException.class, () -> controller.users(invalid, 25));
            assertThat(failure.toResponse().getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        for (int invalid : List.of(-1, 0, 51, Integer.MAX_VALUE)) {
            var failure = assertThrows(ApiException.class, () -> controller.users("test", invalid));
            assertThat(failure.toResponse().getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        verifyNoInteractions(directory, audit);
    }

    @Test
    void roleRevokedBetweenRequestsImmediatelyDeniesSearch() {
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, true);
        when(directory.search("test", 25))
                .thenReturn(new AdminUserDirectory.Result(List.of(), false));
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        controller.users("test", 25);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));

        var failure = assertThrows(ApiException.class, () -> controller.users("test", 25));
        assertThat(failure.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        verify(directory).search("test", 25);
        verify(audit).append(17L, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
    }

    @Test
    void directoryUnavailableDoesNotWriteSuccessAudit() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(directory.search("test", 25))
                .thenThrow(
                        new ApiException(
                                HttpStatus.SERVICE_UNAVAILABLE,
                                "INTERNAL",
                                "Unavailable",
                                List.of()));
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, true);

        var failure = assertThrows(ApiException.class, () -> controller.users("test", 25));
        assertThat(failure.toResponse().getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        verifyNoInteractions(audit);
    }

    @Test
    void auditAppendFailureCannotReturnUserMetadata() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(directory.search("test", 25))
                .thenReturn(new AdminUserDirectory.Result(List.of(), false));
        doThrow(new IllegalStateException("audit unavailable"))
                .when(audit)
                .append(17L, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
        var controller = new AdminUserDirectoryController(roles, directory, current, audit, true);

        assertThrows(RuntimeException.class, () -> controller.users("test", 25));
        var ordered = inOrder(directory, audit);
        ordered.verify(directory).search("test", 25);
        ordered.verify(audit)
                .append(17L, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
    }

    @Test
    void injectedFlagsRequireConsoleUsersAndAudit() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var expected = new AdminUserDirectory.Result(List.of(), false);
        when(directory.search("test", 25)).thenReturn(expected);
        // Exercise the real property binding rather than assuming a constructor boolean is
        // sufficient.
        for (boolean console : List.of(false, true)) {
            for (boolean users : List.of(false, true)) {
                for (boolean auditEnabled : List.of(false, true)) {
                    try (var context = new AnnotationConfigApplicationContext()) {
                        context.getEnvironment()
                                .getPropertySources()
                                .addFirst(
                                        new MapPropertySource(
                                                "test",
                                                Map.of(
                                                        "jausi.admin.console.enabled",
                                                                Boolean.toString(console),
                                                        "jausi.admin.users.enabled",
                                                                Boolean.toString(users),
                                                        "jausi.admin.audit.enabled",
                                                                Boolean.toString(auditEnabled))));
                        context.registerBean(CurrentRoles.class, () -> roles);
                        context.registerBean(AdminUserDirectory.class, () -> directory);
                        context.registerBean(CurrentAccount.class, () -> current);
                        context.registerBean(AuditService.class, () -> audit);
                        context.register(AdminUserDirectoryController.class);
                        context.refresh();
                        var controller = context.getBean(AdminUserDirectoryController.class);
                        if (console && users && auditEnabled) {
                            assertThat(controller.users("test", 25)).isEqualTo(expected);
                        } else {
                            var failure =
                                    assertThrows(
                                            ApiException.class, () -> controller.users("test", 25));
                            assertThat(failure.toResponse().getStatusCode())
                                    .isEqualTo(HttpStatus.FORBIDDEN);
                        }
                    }
                }
            }
        }
        verify(directory).search("test", 25);
        verify(audit).append(17L, AuditAction.USER_DIRECTORY_READ, null, AuditOutcome.SUCCESS);
    }

    @Test
    void serializedDirectoryReturnsOnlyExplicitSupportMetadata() {
        var user =
                new AdminUserDirectory.User(
                        42L, "fixture@test.invalid", true, List.of(AppRole.USER));
        var result = new AdminUserDirectory.Result(List.of(user), true);
        var body = json.readTree(json.writeValueAsString(result));

        assertThat(body.size()).isEqualTo(2);
        assertThat(body.path("truncated").isBoolean()).isTrue();
        assertThat(body.path("truncated").asBoolean()).isTrue();
        var row = body.path("users").get(0);
        assertThat(row.size()).isEqualTo(4);
        assertThat(row.path("accountId").asLong()).isEqualTo(42L);
        assertThat(row.path("email").asString("")).isEqualTo("fixture@test.invalid");
        assertThat(row.path("enabled").asBoolean()).isTrue();
        assertThat(row.path("roles").get(0).asString("")).isEqualTo("USER");
        assertThat(row.has("passwordHash")).isFalse();
        assertThat(row.has("oidcSubject")).isFalse();
        assertThat(row.has("recipe")).isFalse();
        assertThat(row.has("pantry")).isFalse();
    }
}
