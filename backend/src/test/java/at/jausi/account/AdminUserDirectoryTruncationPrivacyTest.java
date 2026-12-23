package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.Pageable;

/** Hidden elevated targets must not change the ADMIN-visible truncation hint. */
class AdminUserDirectoryTruncationPrivacyTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String QUERY = "example.invalid";
    private static final AdminUserDirectoryCandidate ORDINARY =
            new AdminUserDirectoryCandidate(1L, "user@example.invalid", "user-subject");
    private static final AdminUserDirectoryCandidate ELEVATED =
            new AdminUserDirectoryCandidate(2L, "owner@example.invalid", "owner-subject");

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
        when(identity.directoryUser(ORDINARY.subject(), ORDINARY.email()))
                .thenReturn(new KeycloakSessionClient.DirectoryUser(true, Set.of(AppRole.USER)));
        when(identity.directoryUser(ELEVATED.subject(), ELEVATED.email()))
                .thenReturn(
                        new KeycloakSessionClient.DirectoryUser(
                                true, Set.of(AppRole.USER, AppRole.OWNER)));
    }

    private AdminUserDirectory.Result search(List<AdminUserDirectoryCandidate> candidates) {
        when(accounts.adminCandidates(eq(ISSUER), eq(QUERY), any(Pageable.class)))
                .thenReturn(candidates);
        return directory.search(QUERY, 1);
    }

    @Test
    void adminHintCannotDistinguishZeroOrdinaryOrElevatedMatches() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));

        var none = search(List.of());
        assertThat(none.users()).isEmpty();
        assertThat(none.truncated()).isTrue();

        var hidden = search(List.of(ELEVATED));
        assertThat(hidden).isEqualTo(none);

        var ordinary = search(List.of(ORDINARY));
        assertThat(ordinary.truncated()).isTrue();
        assertThat(ordinary.users())
                .extracting(AdminUserDirectory.User::email)
                .containsExactly(ORDINARY.email());

        // Limit+1 candidates may contain an elevated user; the observable response must not
        // change from a search with only the ordinary match.
        assertThat(search(List.of(ORDINARY, ELEVATED))).isEqualTo(ordinary);
        assertThat(search(List.of(ELEVATED, ORDINARY)).truncated()).isTrue();
    }

    @Test
    void ownerHintStillReflectsBoundedCandidateWindow() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));

        assertThat(search(List.of()).truncated()).isFalse();
        assertThat(search(List.of(ORDINARY)).truncated()).isFalse();
        assertThat(search(List.of(ELEVATED)).truncated()).isFalse();
        assertThat(search(List.of(ORDINARY, ELEVATED)).truncated()).isTrue();
    }
}
