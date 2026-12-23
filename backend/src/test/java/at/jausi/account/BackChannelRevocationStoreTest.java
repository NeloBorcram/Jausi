package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.support.ApiTest;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Storage acceptance for verified, session-scoped logout tokens (issue #332). */
@ApiTest
class BackChannelRevocationStoreTest {
    private static final String ISSUER = "https://auth.example.invalid/realms/jausi";
    private static final String CLIENT = "jausi";
    private static final String SUBJECT = "user-1";
    @Autowired BackChannelRevocationRepository repository;
    @Autowired PlatformTransactionManager transactions;
    private BackChannelRevocationStore store;
    private String sid;
    private String jti;
    private Instant expiresAt;

    @BeforeEach
    void setup() {
        store = new BackChannelRevocationStore(repository);
        sid = UUID.randomUUID().toString();
        jti = UUID.randomUUID().toString();
        expiresAt =
                Instant.now().plusSeconds(120).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
    }

    @Test
    void recordedRevocationSurvivesConstructionOfAnotherStore() {
        assertThat(store.record(ISSUER, CLIENT, sid, SUBJECT, jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.RECORDED);

        var next = new BackChannelRevocationStore(repository);
        assertThat(next.isRevoked(ISSUER, CLIENT, sid, SUBJECT)).isTrue();
        assertThat(next.isRevoked(ISSUER, CLIENT, "other-" + sid, SUBJECT)).isFalse();
        assertThat(next.isRevoked(ISSUER, CLIENT, sid, "other-user")).isFalse();
        assertThat(next.isRevoked(ISSUER, "other-client", sid, SUBJECT)).isFalse();
        assertThat(next.isRevoked("https://other.example.invalid", CLIENT, sid, SUBJECT)).isFalse();
    }

    @Test
    void validTokenWithoutSubjectRevokesOnlyItsSession() {
        assertThat(store.record(ISSUER, CLIENT, sid, null, jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.RECORDED);

        assertThat(store.isRevoked(ISSUER, CLIENT, sid, SUBJECT)).isTrue();
        assertThat(store.isRevoked(ISSUER, CLIENT, "other-" + sid, SUBJECT)).isFalse();
    }

    @Test
    void identicalReplayIsIdempotentButConflictingReplayCannotRevokeAnotherSession() {
        assertThat(store.record(ISSUER, CLIENT, sid, SUBJECT, jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.RECORDED);
        var next = new BackChannelRevocationStore(repository);
        assertThat(next.record(ISSUER, CLIENT, sid, SUBJECT, jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.REPLAY);
        assertThat(next.record(ISSUER, CLIENT, "other-" + sid, SUBJECT, jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.CONFLICT);
        assertThat(next.record(ISSUER, CLIENT, sid, "other-user", jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.CONFLICT);
        assertThat(next.record(ISSUER, CLIENT, sid, SUBJECT, jti, expiresAt.plusSeconds(1)))
                .isEqualTo(BackChannelRevocationStore.Outcome.CONFLICT);

        assertThat(next.isRevoked(ISSUER, CLIENT, sid, SUBJECT)).isTrue();
        assertThat(next.isRevoked(ISSUER, CLIENT, "other-" + sid, SUBJECT)).isFalse();
        assertThat(next.isRevoked(ISSUER, CLIENT, sid, "other-user")).isFalse();
    }

    @Test
    void expirationOfTokenDoesNotForgetAlreadyRecordedRevocation() {
        // Models reading a previously persisted, now expired delivery. The caller, not
        // the store, verifies token timestamps before first recording.
        Instant expired = Instant.now().minusSeconds(1);
        assertThat(store.record(ISSUER, CLIENT, sid, SUBJECT, jti, expired))
                .isEqualTo(BackChannelRevocationStore.Outcome.RECORDED);
        assertThat(
                        new BackChannelRevocationStore(repository)
                                .isRevoked(ISSUER, CLIENT, sid, SUBJECT))
                .isTrue();
    }

    @Test
    void rolledBackDeliveryCanBeRetriedWithoutLosingRevocation() {
        assertThatThrownBy(() ->
                        new TransactionTemplate(transactions)
                                .executeWithoutResult(status -> {
                                    assertThat(
                                                    store.record(
                                                            ISSUER, CLIENT, sid, SUBJECT, jti,
                                                            expiresAt))
                                            .isEqualTo(BackChannelRevocationStore.Outcome.RECORDED);
                                    throw new IllegalStateException("rollback");
                                }))
                .isInstanceOf(IllegalStateException.class);
        var next = new BackChannelRevocationStore(repository);
        assertThat(next.isRevoked(ISSUER, CLIENT, sid, SUBJECT)).isFalse();
        assertThat(next.record(ISSUER, CLIENT, sid, SUBJECT, jti, expiresAt))
                .isEqualTo(BackChannelRevocationStore.Outcome.RECORDED);
        assertThat(next.isRevoked(ISSUER, CLIENT, sid, SUBJECT)).isTrue();
    }
}
