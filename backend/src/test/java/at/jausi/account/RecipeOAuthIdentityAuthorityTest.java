package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;

/** Offline recipe permission never derives linked identity status from an old browser session. */
class RecipeOAuthIdentityAuthorityTest {
    private static final String ISSUER = "https://identity.example.invalid/realms/jausi";
    private static final String CLIENT = "jausi";
    private static final String SUBJECT = "recipe-test-subject";

    @Test
    void linkedAccountUsesFreshAuthoritativeStateAndFailsClosedOnOutage() {
        var client = mock(KeycloakSessionClient.class);
        var status = new KeycloakIdentitySessionStatus(ISSUER, CLIENT, client);
        var account = linked(ISSUER, SUBJECT);
        when(client.userEnabled(SUBJECT))
                .thenReturn(true, false)
                .thenThrow(new IllegalStateException("test outage"));
        assertThat(status.isAccountEnabled(account)).isTrue();
        assertThat(status.isAccountEnabled(account)).isFalse();
        assertThat(status.isAccountEnabled(account)).isFalse();
    }

    @Test
    void anUnlinkedOrWrongIssuerOrInvalidSubjectCannotCauseProviderLookup() {
        var client = mock(KeycloakSessionClient.class);
        var status = new KeycloakIdentitySessionStatus(ISSUER, CLIENT, client);
        var standalone = new Account("local@test.invalid", "synthetic-hash");
        assertThat(status.isAccountEnabled(standalone)).isFalse();
        assertThat(status.isAccountEnabled(linked("https://wrong.example.invalid", SUBJECT)))
                .isFalse();
        assertThat(status.isAccountEnabled(linked(ISSUER, " "))).isFalse();
        assertThat(status.isAccountEnabled(linked(ISSUER, "x".repeat(256)))).isFalse();
        assertThat(status.isAccountEnabled(linked(ISSUER, "x\n"))).isFalse();
        verifyNoInteractions(client);
    }

    @Test
    void aProviderWithoutOfflineIdentityAuthorityDefaultsToDeny() {
        IdentitySessionStatus sessionOnly = user -> true;
        assertThat(sessionOnly.isAccountEnabled(linked(ISSUER, SUBJECT))).isFalse();
    }

    @Test
    void wrappedLiveProviderRechecksAccountAuthorityAndDeniesAnOutage() {
        var delegate = mock(IdentitySessionStatus.class);
        var revocations = mock(BackChannelRevocationStore.class);
        var status =
                new RevocationAwareIdentitySessionStatus(ISSUER, CLIENT, delegate, revocations);
        var account = linked(ISSUER, SUBJECT);
        when(delegate.isAccountEnabled(account))
                .thenReturn(true, false)
                .thenThrow(new IllegalStateException("test outage"));
        assertThat(status.isAccountEnabled(account)).isTrue();
        assertThat(status.isAccountEnabled(account)).isFalse();
        assertThat(status.isAccountEnabled(account)).isFalse();
    }

    private static Account linked(String issuer, String subject) {
        var account = new Account("linked@test.invalid", "synthetic-hash");
        account.linkIdentity(issuer, subject);
        return account;
    }
}
