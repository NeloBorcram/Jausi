package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import at.jausi.web.ApiException;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;

class AdminUserDirectoryServiceTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String EMAIL_ONE = "owner@example.invalid";
    private static final String EMAIL_TWO = "user@example.invalid";
    private final AccountRepository accounts = mock(AccountRepository.class);

    @SuppressWarnings("unchecked")
    private final ObjectProvider<KeycloakSessionClient> source = mock(ObjectProvider.class);

    private final KeycloakSessionClient identity = mock(KeycloakSessionClient.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final AdminUserDirectory directory =
            new AdminUserDirectory(accounts, source, roles, ISSUER);

    @BeforeEach
    void configureSource() {
        when(source.getIfAvailable()).thenReturn(identity);
        when(accounts.adminCandidates(
                        eq(ISSUER),
                        eq("example.invalid"),
                        org.mockito.ArgumentMatchers.any(Pageable.class)))
                .thenReturn(
                        List.of(
                                new AdminUserDirectoryCandidate(1L, EMAIL_ONE, "owner-subject"),
                                new AdminUserDirectoryCandidate(2L, EMAIL_TWO, "user-subject")));
        when(identity.directoryUser("owner-subject", EMAIL_ONE))
                .thenReturn(
                        new KeycloakSessionClient.DirectoryUser(
                                false, Set.of(AppRole.USER, AppRole.OWNER)));
        when(identity.directoryUser("user-subject", EMAIL_TWO))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.USER)));
    }

    @Test
    void onlyOwnerMayBrowseAndTheOverviewIsCapped() {
        when(roles.roles()).thenReturn(Set.of(AppRole.OWNER));
        directory.search(null, 50);
        var page = ArgumentCaptor.forClass(Pageable.class);
        verify(accounts).adminCandidates(eq(ISSUER), eq(""), page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(11);
        when(roles.roles()).thenReturn(Set.of(AppRole.ADMIN));
        var error = assertThrows(ApiException.class, () -> directory.search(null, 10));
        assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void onlyOwnerMayContinueAStableBoundedPage() {
        when(roles.roles()).thenReturn(Set.of(AppRole.OWNER));
        when(accounts.adminCandidatesAfter(
                        eq(ISSUER),
                        eq(""),
                        eq(1L),
                        org.mockito.ArgumentMatchers.any(Pageable.class)))
                .thenReturn(
                        List.of(new AdminUserDirectoryCandidate(2L, EMAIL_TWO, "user-subject")));
        assertThat(directory.search(null, 50, 1L).users())
                .extracting(AdminUserDirectory.User::accountId)
                .containsExactly(2L);
        var page = ArgumentCaptor.forClass(Pageable.class);
        verify(accounts).adminCandidatesAfter(eq(ISSUER), eq(""), eq(1L), page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(11);
        when(roles.roles()).thenReturn(Set.of(AppRole.ADMIN));
        var error =
                assertThrows(ApiException.class, () -> directory.search("example.invalid", 10, 1L));
        assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void ownerCanSeeVerifiedDisabledAndElevatedTargetsAndQueryIsBounded() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var result = directory.search("EXAMPLE.INVALID", 25);
        assertThat(result.users()).hasSize(2);
        assertThat(result.users().getFirst().enabled()).isFalse();
        assertThat(result.users().getFirst().roles()).contains(AppRole.OWNER);
        var page = ArgumentCaptor.forClass(Pageable.class);
        verify(accounts).adminCandidates(eq(ISSUER), eq("example.invalid"), page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(26);
    }

    @Test
    void adminDoesNotReceiveElevatedTargetMetadata() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        assertThat(directory.search("example.invalid", 25).users())
                .extracting(AdminUserDirectory.User::email)
                .containsExactly(EMAIL_TWO);
    }

    @Test
    void adminCanFindModeratorWithoutSeeingOwnerOrDev() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        when(identity.directoryUser("user-subject", EMAIL_TWO))
                .thenReturn(
                        new KeycloakSessionClient.DirectoryUser(
                                true, Set.of(AppRole.USER, AppRole.MODERATOR)));
        assertThat(directory.search("example.invalid", 25).users())
                .extracting(AdminUserDirectory.User::email)
                .containsExactly(EMAIL_TWO);
    }

    @Test
    void unavailableTargetCannotReturnPartialResults() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(identity.directoryUser("user-subject", EMAIL_TWO))
                .thenThrow(new IllegalStateException("source unavailable"));
        var error = assertThrows(ApiException.class, () -> directory.search("example.invalid", 25));
        assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @Test
    void missingPrivateRoleSourceFailsClosed() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(source.getIfAvailable()).thenReturn(null);
        var error = assertThrows(ApiException.class, () -> directory.search("example.invalid", 25));
        assertThat(error.toResponse().getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }
}
