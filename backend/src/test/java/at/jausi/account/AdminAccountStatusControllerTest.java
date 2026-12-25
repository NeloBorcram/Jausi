package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionCoordinator.Result;
import at.jausi.account.AdminActionPolicy.Action;
import at.jausi.web.ApiException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import tools.jackson.databind.json.JsonMapper;

/** Acceptance of the narrow HTTP boundary; live-role/MFA policy has separate command tests. */
class AdminAccountStatusControllerTest {
    private final StagingAdminCommand command = mock(StagingAdminCommand.class);
    private final AdminAccountStatusController controller =
            new AdminAccountStatusController(command, true, true);

    @Test
    void eitherMissingActivationOrMissingProtectedStagingBoundaryDeniesWithoutCommand() {
        for (boolean[] gates :
                List.of(
                        new boolean[] {false, false},
                        new boolean[] {false, true},
                        new boolean[] {true, false})) {
            var disabled = new AdminAccountStatusController(command, gates[0], gates[1]);
            assertError(HttpStatus.FORBIDDEN, () -> disabled.change(8L, Map.of("enabled", false)));
        }
        verifyNoInteractions(command);
    }

    @Test
    void suspensionAndResumeDelegateOnceAndCannotSupplyActorRoleOrOperationId() {
        when(command.execute(8L, Action.SUSPEND, null)).thenReturn(Result.COMPLETE);
        when(command.execute(9L, Action.RESUME, null)).thenReturn(Result.COMPLETE);
        assertOutcome(controller.change(8L, Map.of("enabled", false)), 200, "COMPLETE");
        assertOutcome(controller.change(9L, Map.of("enabled", true)), 200, "COMPLETE");
        verify(command).execute(8L, Action.SUSPEND, null);
        verify(command).execute(9L, Action.RESUME, null);
        verifyNoMoreInteractions(command);
    }

    @Test
    void rejectsMalformedBodiesAndExtraneousIdentityOrActionFieldsBeforeCommand() {
        List<Map<String, Object>> bodies =
                List.of(
                        Map.of(),
                        Map.of("enabled", "true"),
                        Map.of("enabled", 1),
                        Map.of("enabled", List.of(true)),
                        Map.of("enabled", Map.of()),
                        Map.of("enabled", false, "actorId", 4),
                        Map.of("enabled", false, "operationId", "synthetic-operation"),
                        Map.of("enabled", false, "subject", "synthetic-other-subject"),
                        Map.of("enabled", false, "role", "OWNER"),
                        Map.of("enabled", false, "action", "GRANT_ROLE"));
        for (var body : bodies)
            assertError(HttpStatus.BAD_REQUEST, () -> controller.change(8L, body));
        Map<String, Object> nullEnabled = new HashMap<>();
        nullEnabled.put("enabled", null);
        assertError(HttpStatus.BAD_REQUEST, () -> controller.change(8L, nullEnabled));
        assertError(HttpStatus.BAD_REQUEST, () -> controller.change(8L, null));
        verifyNoInteractions(command);
    }

    @Test
    void rejectsNonpositiveTargetBeforeCommand() {
        assertError(HttpStatus.BAD_REQUEST, () -> controller.change(0L, Map.of("enabled", false)));
        assertError(HttpStatus.BAD_REQUEST, () -> controller.change(-1L, Map.of("enabled", false)));
        verifyNoInteractions(command);
    }

    @Test
    void deniedAndUnavailableAreErrorsRatherThanCompletedChanges() {
        when(command.execute(8L, Action.SUSPEND, null))
                .thenReturn(Result.DENIED, Result.UNAVAILABLE);
        assertError(HttpStatus.FORBIDDEN, () -> controller.change(8L, Map.of("enabled", false)));
        assertError(
                HttpStatus.SERVICE_UNAVAILABLE,
                () -> controller.change(8L, Map.of("enabled", false)));
    }

    @Test
    void busyConfirmedFailureAndPendingRemainDistinguishableAndAreNotRetried() {
        when(command.execute(8L, Action.SUSPEND, null))
                .thenReturn(Result.BUSY, Result.CONFIRMED_FAILURE, Result.PENDING);
        assertOutcome(controller.change(8L, Map.of("enabled", false)), 200, "BUSY");
        assertOutcome(controller.change(8L, Map.of("enabled", false)), 200, "CONFIRMED_FAILURE");
        assertOutcome(controller.change(8L, Map.of("enabled", false)), 202, "PENDING");
        org.mockito.Mockito.verify(command, org.mockito.Mockito.times(3))
                .execute(8L, Action.SUSPEND, null);
    }

    @Test
    void nullOrThrownCommandOutcomeIsPendingWithoutExposingProviderDetailsOrRetrying() {
        when(command.execute(anyLong(), any(Action.class), isNull()))
                .thenReturn(null)
                .thenThrow(new IllegalStateException("synthetic-provider-token"));
        assertOutcome(controller.change(8L, Map.of("enabled", false)), 202, "PENDING");
        assertOutcome(controller.change(8L, Map.of("enabled", false)), 202, "PENDING");
        org.mockito.Mockito.verify(command, org.mockito.Mockito.times(2))
                .execute(8L, Action.SUSPEND, null);
    }

    @Test
    void mapsOnlyNarrowStatusMutationRoute() throws Exception {
        var method =
                AdminAccountStatusController.class.getDeclaredMethod(
                        "change", long.class, Map.class);
        var mapping = method.getAnnotation(PostMapping.class);
        assertThat(mapping).isNotNull();
        assertThat(mapping.value()).containsExactly("/api/admin/users/{targetId}/status");
    }

    private static void assertOutcome(ResponseEntity<?> response, int status, String outcome) {
        assertThat(response.getStatusCode().value()).isEqualTo(status);
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(JsonMapper.builder().build().writeValueAsString(response.getBody()))
                .isEqualTo("{\"outcome\":\"" + outcome + "\"}");
    }

    private static void assertError(HttpStatus status, Runnable call) {
        assertThatThrownBy(call::run)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> assertThat(error.toResponse().getStatusCode()).isEqualTo(status));
    }
}
