package at.jausi.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** Narrow read scope uses effective server permissions, not request-supplied actor or role. */
class AuditReadScopeTest {
    private static final long ACTOR = 42L;
    private static final long OTHER = 43L;
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final AuditService audit = mock(AuditService.class);
    private final AuditController controller = new AuditController(current, roles, audit, true);

    @Test
    void moderatorReadIsScopedToCurrentActor() {
        when(current.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.MODERATOR));
        when(audit.recentFor(ACTOR)).thenReturn(List.of(event(ACTOR)));

        assertThat(controller.recent()).containsExactly(event(ACTOR));
        verify(audit).recentFor(ACTOR);
        verify(audit, never()).recentAll();
        verify(audit).append(ACTOR, AuditAction.AUDIT_READ, null, AuditOutcome.SUCCESS);
    }

    @Test
    void adminAndOwnerCanReadAllWhenServerGrantsEffectiveRole() {
        when(current.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        when(audit.recentAll()).thenReturn(List.of(event(ACTOR), event(OTHER)));
        assertThat(controller.recent()).containsExactly(event(ACTOR), event(OTHER));

        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        assertThat(controller.recent()).containsExactly(event(ACTOR), event(OTHER));
    }

    @Test
    void developerIsDeniedWithoutReadingRows() {
        when(current.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.DEV));
        ApiException denied = assertThrows(ApiException.class, controller::recent);
        assertThat(denied.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        verify(audit, never()).recentAll();
        verify(audit, never()).recentFor(ACTOR);
        verify(audit).append(ACTOR, AuditAction.AUDIT_READ, null, AuditOutcome.DENIED);
    }

    @Test
    void featureDisabledEvenForOwnerNeverReturnsAuditRows() {
        when(current.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        AuditController disabled = new AuditController(current, roles, audit, false);
        assertThrows(ApiException.class, disabled::recent);
        verify(audit, never()).recentAll();
    }

    @Test
    void auditReadCannotReturnDataIfSuccessCannotBeRecorded() {
        when(current.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(audit.recentAll()).thenReturn(List.of(event(ACTOR)));
        org.mockito.Mockito.doThrow(new IllegalStateException("test audit storage outage"))
                .when(audit)
                .append(ACTOR, AuditAction.AUDIT_READ, null, AuditOutcome.SUCCESS);
        assertThrows(RuntimeException.class, controller::recent);
    }

    private static AuditEvent event(long actor) {
        return new AuditEvent(
                actor,
                actor,
                null,
                AuditAction.AUDIT_READ,
                Instant.parse("2026-12-01T10:00:00Z"),
                AuditOutcome.SUCCESS);
    }
}
