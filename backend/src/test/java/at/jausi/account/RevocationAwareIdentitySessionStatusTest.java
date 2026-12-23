package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** A previously validated session is still denied when its authoritative binding was revoked. */
class RevocationAwareIdentitySessionStatusTest {
    private static final String ISSUER = "https://identity.example.invalid/realms/jausi";
    private static final String CLIENT = "jausi";
    private static final String SUBJECT = "test-subject";
    private static final String SID = "test-session";
    private final IdentitySessionStatus delegate = mock(IdentitySessionStatus.class);
    private final BackChannelRevocationStore store = mock(BackChannelRevocationStore.class);
    private final RevocationAwareIdentitySessionStatus status =
            new RevocationAwareIdentitySessionStatus(ISSUER, CLIENT, delegate, store);

    private LinkedOidcUser user(Map<String, Object> changes) {
        var claims =
                new HashMap<String, Object>(
                        Map.of("iss", ISSUER, "sub", SUBJECT, "aud", List.of(CLIENT), "sid", SID));
        changes.forEach((name, value) -> {
            if (value == null) claims.remove(name);
            else claims.put(name, value);
        });
        var user = mock(LinkedOidcUser.class);
        when(user.getIdToken())
                .thenReturn(
                        new OidcIdToken(
                                "test-id-token",
                                Instant.now().minusSeconds(10),
                                Instant.now().plusSeconds(120),
                                claims));
        return user;
    }

    @Test
    void checksExactBindingOnEveryUseAndNeverCachesPositiveResult() {
        var user = user(Map.of());
        when(delegate.isActive(user)).thenReturn(true);
        when(store.isRevoked(ISSUER, CLIENT, SID, SUBJECT)).thenReturn(false, true);
        assertThat(status.isActive(user)).isTrue();
        assertThat(status.isActive(user)).isFalse();
    }

    @Test
    void otherSessionOfSameSubjectIsNotRevoked() {
        var next = user(Map.of("sid", "test-other-session"));
        when(delegate.isActive(next)).thenReturn(true);
        when(store.isRevoked(ISSUER, CLIENT, SID, SUBJECT)).thenReturn(true);
        when(store.isRevoked(ISSUER, CLIENT, "test-other-session", SUBJECT)).thenReturn(false);
        assertThat(status.isActive(next)).isTrue();
        verify(store).isRevoked(ISSUER, CLIENT, "test-other-session", SUBJECT);
    }

    @Test
    void revokedSessionIsDeniedAndProviderFailureRemainsDenied() {
        var user = user(Map.of());
        when(delegate.isActive(user)).thenReturn(true);
        when(store.isRevoked(ISSUER, CLIENT, SID, SUBJECT)).thenReturn(true);
        assertThat(status.isActive(user)).isFalse();

        when(store.isRevoked(ISSUER, CLIENT, SID, SUBJECT)).thenReturn(false);
        when(delegate.isActive(user)).thenThrow(new IllegalStateException("test provider outage"));
        assertThat(status.isActive(user)).isFalse();
    }

    @Test
    void storageFailureDeniesEvenWhenLiveProviderWouldAccept() {
        var user = user(Map.of());
        when(delegate.isActive(user)).thenReturn(true);
        when(store.isRevoked(ISSUER, CLIENT, SID, SUBJECT))
                .thenThrow(new IllegalStateException("test storage outage"));
        assertThat(status.isActive(user)).isFalse();
    }

    @Test
    void invalidTokenBindingCannotQueryRevocationsOrProvider() {
        for (var claims :
                List.<Map<String, Object>>of(
                        Map.of("iss", "https://wrong.example.invalid"),
                        Map.of("aud", List.of("other")),
                        Map.of("azp", "other"),
                        Map.of("sub", " "),
                        Map.of("sid", ""),
                        Map.of("sid", 123))) {
            assertThat(status.isActive(user(claims))).isFalse();
        }
        var missing = new HashMap<String, Object>();
        missing.put("sid", null);
        assertThat(status.isActive(user(missing))).isFalse();
        verifyNoInteractions(store, delegate);
    }
}
