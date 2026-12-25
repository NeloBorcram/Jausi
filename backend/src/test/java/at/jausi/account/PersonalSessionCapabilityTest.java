package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class PersonalSessionCapabilityTest {
    @Test
    void readCapabilityUsesTheSameCompleteGateAsTheMutationAndPreservesTheSnapshot() {
        var current = mock(CurrentAccount.class);
        var account = mock(Account.class);
        var sessions = mock(PersonalSessionOverview.class);
        var request = new MockHttpServletRequest();
        var rows = List.of(new PersonalSessionOverview.Summary(true, Instant.EPOCH));
        when(current.get()).thenReturn(account);
        when(sessions.read(account, request))
                .thenReturn(new PersonalSessionOverview.Overview(rows, true));

        for (boolean enabled : new boolean[] {false, true}) {
            for (String environment :
                    new String[] {"UNKNOWN", "PRODUCTION", "STAGING", "staging"}) {
                for (boolean protectedStaging : new boolean[] {false, true}) {
                    var controller =
                            new PersonalSessionController(
                                    current, sessions, enabled, environment, protectedStaging);
                    var result = controller.overview(request);
                    assertThat(result.getHeaders().getCacheControl()).isEqualTo("no-store");
                    assertThat(result.getBody().sessions()).isEqualTo(rows);
                    assertThat(result.getBody().truncated()).isTrue();
                    assertThat(result.getBody().canRevokeOthers())
                            .isEqualTo(
                                    enabled && "STAGING".equals(environment) && protectedStaging);
                }
            }
        }
        assertThat(
                        new PersonalSessionController(current, sessions)
                                .overview(request)
                                .getBody()
                                .canRevokeOthers())
                .isFalse();
    }
}
