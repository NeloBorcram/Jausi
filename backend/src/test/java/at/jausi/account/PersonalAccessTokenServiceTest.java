package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import at.jausi.web.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

class PersonalAccessTokenServiceTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final Instant NOW = Instant.parse("2026-12-31T12:00:00Z");
    private static final long OWNER = 17L;
    private static final String TOKEN = "jp_" + "A".repeat(43);
    private final PersonalAccessTokenRepository repository =
            mock(PersonalAccessTokenRepository.class);
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final PersonalAccessTokenRolePolicy policy = mock(PersonalAccessTokenRolePolicy.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final AccountWriteLock lock = mock(AccountWriteLock.class);
    private final LinkedDeletionStore deletions = mock(LinkedDeletionStore.class);
    private final AdminActionLedgerRepository actions = mock(AdminActionLedgerRepository.class);
    private final KeycloakSessionClient identity = mock(KeycloakSessionClient.class);

    @SuppressWarnings("unchecked")
    private final ObjectProvider<KeycloakSessionClient> provider = mock(ObjectProvider.class);

    private final Account account = mock(Account.class);
    private PersonalAccessTokenService service;

    @BeforeEach
    void setup() {
        when(current.get()).thenReturn(account);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        when(policy.allowed()).thenReturn(Set.of(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR));
        when(account.getId()).thenReturn(OWNER);
        when(account.isLinked()).thenReturn(true);
        when(account.getOidcIssuer()).thenReturn(ISSUER);
        when(account.getOidcSubject()).thenReturn("subject");
        when(account.getEmail()).thenReturn("test@example.org");
        when(accounts.findById(OWNER)).thenReturn(Optional.of(account));
        when(lock.acquire(OWNER)).thenReturn(true);
        when(provider.getIfAvailable()).thenReturn(identity);
        when(actions.hasPendingAccessChange(OWNER)).thenReturn(false);
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.ADMIN)));
        service =
                new PersonalAccessTokenService(
                        repository,
                        current,
                        roles,
                        policy,
                        accounts,
                        lock,
                        deletions,
                        actions,
                        provider,
                        Clock.fixed(NOW, ZoneOffset.UTC),
                        ISSUER,
                        "auto",
                        true);
    }

    @Test
    void issuesRandomSecretAndPersistsOnlyDigestAndOwner() {
        var issued = service.issue("Automation", List.of("ingredients:read"), 24);
        assertThat(issued.token()).matches("jp_[A-Za-z0-9_-]{43}");
        assertThat(issued.expiresAt()).isEqualTo(NOW.plusSeconds(86400));
        assertThat(issued.toString()).doesNotContain(issued.token());
        var captor = ArgumentCaptor.forClass(PersonalAccessToken.class);
        verify(repository).saveAndFlush(captor.capture());
        var stored = captor.getValue();
        assertThat(stored.owner()).isEqualTo(OWNER);
        assertThat(stored.scopes()).containsExactly("ingredients:read");
        assertThat(stored.issuingRoles()).containsExactly(AppRole.ADMIN);
        assertThat(service.issue("Another", List.of("ingredients:read"), 1).token())
                .isNotEqualTo(issued.token());
    }

    @Test
    void rejectsUnknownScopesAndExcessiveValidity() {
        assertThatThrownBy(() -> service.issue("Test", List.of("admin:write"), 24))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.issue("Test", List.of("ingredients:read"), 721))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() ->
                        service.issue("Test", List.of("ingredients:read", "ingredients:read"), 1))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void authenticatesOnlyActiveTokenAndCurrentAdministrator() {
        var token = grant(NOW.plusSeconds(60));
        when(repository.findByTokenHash(PersonalAccessTokenService.digest(TOKEN)))
                .thenReturn(Optional.of(token));
        assertThat(service.authenticate(TOKEN).accountId()).isEqualTo(OWNER);
        assertThat(service.authenticate(TOKEN).scopes()).containsExactly("ingredients:read");
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.USER)));
        denied();
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(false, Set.of(AppRole.ADMIN)));
        denied();
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.ADMIN)));
        token.revoke(NOW);
        denied();
    }

    @Test
    void rejectsExpiryDeletionPendingAndUnrecognizedCredentials() {
        when(repository.findByTokenHash(PersonalAccessTokenService.digest(TOKEN)))
                .thenReturn(Optional.of(grant(NOW)));
        denied();
        when(repository.findByTokenHash(PersonalAccessTokenService.digest(TOKEN)))
                .thenReturn(Optional.of(grant(NOW.plusSeconds(60))));
        when(deletions.isPending(OWNER)).thenReturn(true);
        denied();
        when(deletions.isPending(OWNER)).thenReturn(false);
        when(actions.hasPendingAccessChange(OWNER)).thenReturn(true);
        denied();
        assertThatThrownBy(() -> service.authenticate("invalid"))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
    }

    @Test
    void revocationCannotTargetAnotherAccount() {
        var id = UUID.randomUUID();
        when(repository.findByIdAndAccountId(id, OWNER)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.revoke(id)).isInstanceOf(ApiException.class);
        verify(repository).findByIdAndAccountId(id, OWNER);
    }

    @Test
    void moderatorCanIssueOnlyWhenPolicyAllowsAndLosesAccessOnRoleLoss() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.MODERATOR));
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(
                        new KeycloakSessionClient.DirectoryUser(
                                true, Set.of(AppRole.USER, AppRole.MODERATOR)));
        var issued = service.issue("Moderator", List.of("ingredients:read"), 1);
        var captor = ArgumentCaptor.forClass(PersonalAccessToken.class);
        verify(repository).saveAndFlush(captor.capture());
        var token = captor.getValue();
        assertThat(token.issuingRoles()).containsExactly(AppRole.MODERATOR);
        when(repository.findByTokenHash(PersonalAccessTokenService.digest(issued.token())))
                .thenReturn(Optional.of(token));
        assertThat(service.authenticate(issued.token()).accountId()).isEqualTo(OWNER);
        when(policy.allowed()).thenReturn(Set.of(AppRole.USER));
        assertThatThrownBy(() -> service.authenticate(issued.token()))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
        when(policy.allowed()).thenReturn(Set.of(AppRole.MODERATOR, AppRole.USER));
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.USER)));
        assertThatThrownBy(() -> service.authenticate(issued.token()))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
    }

    @Test
    void userCanIssueOnlyWhenExplicitlyEnabledButMayAlwaysRevokeOwnToken() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        when(identity.directoryUser("subject", "test@example.org"))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.USER)));
        assertThat(service.list().scopes()).isEmpty();
        assertThatThrownBy(() -> service.issue("User", List.of("ingredients:read"), 1))
                .isInstanceOf(ApiException.class);
        var token = grant(NOW.plusSeconds(60));
        when(repository.findByIdAndAccountId(token.id(), OWNER)).thenReturn(Optional.of(token));
        service.revoke(token.id());
        assertThat(token.active(NOW)).isFalse();
        when(policy.allowed()).thenReturn(Set.of(AppRole.USER));
        assertThat(service.list().scopes()).contains("ingredients:read");
        assertThat(service.issue("User", List.of("ingredients:read"), 1).token()).startsWith("jp_");
    }

    @Test
    void policyCannotBeManagedByModerator() {
        when(roles.roles()).thenReturn(Set.of(AppRole.MODERATOR, AppRole.USER));
        org.mockito.Mockito.doThrow(
                        new ApiException(
                                org.springframework.http.HttpStatus.FORBIDDEN,
                                "FORBIDDEN",
                                "Permission denied.",
                                List.of()))
                .when(roles)
                .requireAny(AppRole.OWNER, AppRole.ADMIN);
        assertThatThrownBy(() -> service.adminPolicy()).isInstanceOf(ApiException.class);
    }

    private PersonalAccessToken grant(Instant expiry) {
        return new PersonalAccessToken(
                UUID.randomUUID(),
                OWNER,
                "test",
                PersonalAccessTokenService.digest(TOKEN),
                List.of("ingredients:read"),
                NOW.minusSeconds(60),
                expiry);
    }

    private void denied() {
        assertThatThrownBy(() -> service.authenticate(TOKEN))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
    }
}
