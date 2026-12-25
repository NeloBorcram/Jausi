package at.jausi.account;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

class DeletionReauthenticationTest {
    private static final Instant NOW = Instant.parse("2026-12-25T10:00:00Z");

    @Test
    void onlyAFreshMatchingValidatedIdentityCanConsumeTheConfirmation() {
        var session = new MockHttpSession();
        var proof =
                new AccountDeletionReauthentication.Intent(
                        41, "https://auth-staging.jausi.at/realms/jausi", "subject-one", NOW);
        session.setAttribute(AccountDeletionReauthentication.KEY, proof);
        var user = user("subject-one", NOW);
        assertThat(AccountDeletionReauthentication.consume(session, 41, user, NOW.plusSeconds(10)))
                .isTrue();
        assertThat(AccountDeletionReauthentication.consume(session, 41, user, NOW.plusSeconds(10)))
                .isFalse();
    }

    @Test
    void oldAuthenticationWrongIdentityAndExpiredIntentFailClosed() {
        for (OidcUser user :
                new OidcUser[] {user("subject-one", NOW.minusSeconds(30)), user("other", NOW)}) {
            var session = new MockHttpSession();
            session.setAttribute(
                    AccountDeletionReauthentication.KEY,
                    new AccountDeletionReauthentication.Intent(
                            41, "https://auth-staging.jausi.at/realms/jausi", "subject-one", NOW));
            assertThat(
                            AccountDeletionReauthentication.consume(
                                    session, 41, user, NOW.plusSeconds(10)))
                    .isFalse();
        }
        var session = new MockHttpSession();
        session.setAttribute(
                AccountDeletionReauthentication.KEY,
                new AccountDeletionReauthentication.Intent(
                        41, "https://auth-staging.jausi.at/realms/jausi", "subject-one", NOW));
        assertThat(
                        AccountDeletionReauthentication.consume(
                                session, 41, user("subject-one", NOW), NOW.plusSeconds(301)))
                .isFalse();
    }

    @Test
    void anAlreadyFreshTokenCannotConfirmTheIntentWithoutAnotherLogin() {
        var account = new Account("example@example.org", null);
        account.linkIdentity("https://auth-staging.jausi.at/realms/jausi", "subject-one");
        org.springframework.test.util.ReflectionTestUtils.setField(account, "id", 41L);
        var session = new MockHttpSession();
        var current = user("subject-one", NOW);
        AccountDeletionReauthentication.begin(session, account, current, NOW);
        assertThat(
                        AccountDeletionReauthentication.consume(
                                session, 41, current, NOW.plusSeconds(1)))
                .isFalse();
    }

    private OidcUser user(String subject, Instant authentication) {
        var user = mock(OidcUser.class);
        var token =
                new OidcIdToken(
                        "synthetic-token",
                        NOW,
                        NOW.plusSeconds(3600),
                        Map.of(
                                "iss",
                                "https://auth-staging.jausi.at/realms/jausi",
                                "sub",
                                subject,
                                "auth_time",
                                authentication.getEpochSecond()));
        when(user.getIdToken()).thenReturn(token);
        when(user.getIssuer()).thenReturn(token.getIssuer());
        when(user.getSubject()).thenReturn(subject);
        return user;
    }
}
