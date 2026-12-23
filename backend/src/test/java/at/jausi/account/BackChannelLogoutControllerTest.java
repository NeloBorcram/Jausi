package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.BackChannelRevocationStore.Outcome;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;

/** Delivery must be acknowledged only after verification and durable, unambiguous recording. */
class BackChannelLogoutControllerTest {
    private static final String ISSUER = "https://identity.example.invalid/realms/jausi";
    private static final String CLIENT = "jausi";
    private static final String SID = "test-session";
    private static final String SUBJECT = "test-subject";
    private static final String JTI = "test-delivery";
    private static final String TOKEN = "test-logout-token";
    private static final Instant EXP = Instant.now().plusSeconds(120);

    private final BackChannelLogoutTokenVerifier verifier =
            mock(BackChannelLogoutTokenVerifier.class);
    private final BackChannelRevocationStore store = mock(BackChannelRevocationStore.class);
    private final BackChannelLogoutController controller =
            new BackChannelLogoutController(verifier, store, ISSUER, CLIENT);

    @BeforeEach
    void validToken() {
        when(verifier.verify(TOKEN)).thenReturn(jwt(SUBJECT));
    }

    private static Jwt jwt(String subject) {
        var builder =
                Jwt.withTokenValue(TOKEN)
                        .header("alg", "RS256")
                        .issuer(ISSUER)
                        .audience(List.of(CLIENT))
                        .claim("sid", SID)
                        .claim("jti", JTI)
                        .issuedAt(EXP.minusSeconds(120))
                        .expiresAt(EXP);
        if (subject != null) builder.subject(subject);
        return builder.build();
    }

    @Test
    void acknowledgesOnlyAfterRecordingVerifiedBinding() {
        when(store.record(ISSUER, CLIENT, SID, SUBJECT, JTI, EXP)).thenReturn(Outcome.RECORDED);
        var response = controller.logout(TOKEN);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody()).isNull();
        var ordered = inOrder(verifier, store);
        ordered.verify(verifier).verify(TOKEN);
        ordered.verify(store).record(ISSUER, CLIENT, SID, SUBJECT, JTI, EXP);
    }

    @Test
    void identicalReplayIsAcknowledgedWithoutChangingBinding() {
        when(store.record(ISSUER, CLIENT, SID, SUBJECT, JTI, EXP)).thenReturn(Outcome.REPLAY);
        assertThat(controller.logout(TOKEN).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void conflictingReplayIsRejected() {
        when(store.record(ISSUER, CLIENT, SID, SUBJECT, JTI, EXP)).thenReturn(Outcome.CONFLICT);
        assertThat(controller.logout(TOKEN).getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void unverifiedDeliveryNeverReachesStore() {
        when(verifier.verify(TOKEN)).thenThrow(new JwtException("invalid test token"));
        assertThat(controller.logout(TOKEN).getStatusCode().value()).isEqualTo(400);
        verifyNoInteractions(store);
    }

    @Test
    void failedStorageIsNotAcknowledged() {
        when(store.record(ISSUER, CLIENT, SID, SUBJECT, JTI, EXP))
                .thenThrow(new IllegalStateException("test storage outage"));
        assertThat(controller.logout(TOKEN).getStatusCode().value()).isEqualTo(503);
    }

    @Test
    void optionalSubjectDoesNotBecomeAccountWideRevocation() {
        when(verifier.verify(TOKEN)).thenReturn(jwt(null));
        when(store.record(ISSUER, CLIENT, SID, null, JTI, EXP)).thenReturn(Outcome.RECORDED);
        assertThat(controller.logout(TOKEN).getStatusCode().value()).isEqualTo(200);
    }
}
