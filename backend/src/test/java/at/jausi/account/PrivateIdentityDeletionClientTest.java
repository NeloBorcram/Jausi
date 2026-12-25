package at.jausi.account;

import static org.assertj.core.api.Assertions.*;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class PrivateIdentityDeletionClientTest {
    private final IdentityDeployment deployment = IdentityDeployment.staging();
    private final LinkedAccountDeletion.Target target =
            new LinkedAccountDeletion.Target(41, deployment.issuer(), "subject-one");

    @Test
    void acknowledgementAloneIsNotSuccessAndNoAutomaticRetryOccurs() {
        var calls = new ArrayList<String>();
        var statuses = new ArrayDeque<>(List.of(200, 204, 200));
        var client =
                new PrivateIdentityDeletionClient(
                        deployment,
                        () -> "synthetic-token",
                        t -> true,
                        (u, m, b) -> {
                            calls.add(m);
                            return statuses.remove();
                        });
        assertThat(client.removeAndConfirmAbsent(target)).isFalse();
        assertThat(calls).containsExactly("GET", "DELETE", "GET");
    }

    @Test
    void ambiguousDeleteAndPrivilegedTargetRemainPendingWithoutAnotherDelete() {
        var calls = new ArrayList<String>();
        var client =
                new PrivateIdentityDeletionClient(
                        deployment,
                        () -> "synthetic-token",
                        t -> false,
                        (u, m, b) -> {
                            calls.add(m);
                            return 200;
                        });
        assertThat(client.removeAndConfirmAbsent(target)).isFalse();
        assertThat(calls).containsExactly("GET");
        calls.clear();
        var statuses = new ArrayDeque<>(List.of(200, 503));
        client =
                new PrivateIdentityDeletionClient(
                        deployment,
                        () -> "synthetic-token",
                        t -> true,
                        (u, m, b) -> {
                            calls.add(m);
                            return statuses.remove();
                        });
        assertThat(client.removeAndConfirmAbsent(target)).isFalse();
        assertThat(calls).containsExactly("GET", "DELETE");
    }

    @Test
    void alreadyAbsentIdentityCompletesWithoutIssuingAnotherDelete() {
        var calls = new ArrayList<String>();
        var client =
                new PrivateIdentityDeletionClient(
                        deployment,
                        () -> "synthetic-token",
                        t -> {
                            throw new AssertionError();
                        },
                        (u, m, b) -> {
                            calls.add(m);
                            return 404;
                        });
        assertThat(client.removeAndConfirmAbsent(target)).isTrue();
        assertThat(calls).containsExactly("GET");
    }

    @Test
    void crossEnvironmentAndInjectedSubjectNeverReachTheNetwork() {
        var client =
                new PrivateIdentityDeletionClient(
                        deployment,
                        () -> "synthetic-token",
                        t -> true,
                        (u, m, b) -> {
                            throw new AssertionError();
                        });
        assertThat(
                        client.removeAndConfirmAbsent(
                                new LinkedAccountDeletion.Target(
                                        41, "https://auth.jausi.at/realms/jausi", "subject-one")))
                .isFalse();
        assertThat(
                        client.removeAndConfirmAbsent(
                                new LinkedAccountDeletion.Target(
                                        41, deployment.issuer(), "../another")))
                .isFalse();
    }
}
