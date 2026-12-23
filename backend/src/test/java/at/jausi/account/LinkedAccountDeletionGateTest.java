package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * A legacy password must never delete a linked account until the coordinated IdP deletion exists.
 */
class LinkedAccountDeletionGateTest {
    @Test
    void migrationAfterRequestReadStillBlocksLegacyDeletionAtTheLockedAccount() {
        long id = 42;
        Account stale = account(id, "legacy-hash");
        Account linked = account(id, null);
        linked.linkIdentity("https://identity.example.org/realms/test", "test-subject");
        AccountRepository repository = mock(AccountRepository.class);
        PasswordEncoder passwords = mock(PasswordEncoder.class);
        FindByIndexNameSessionRepository<?> sessions = mock(FindByIndexNameSessionRepository.class);
        AccountService service = new AccountService(repository, passwords, sessions);
        when(repository.findByIdForUpdate(id)).thenReturn(Optional.of(linked));

        assertThatThrownBy(() -> service.delete(stale, "former-password"))
                .isInstanceOf(AccountService.WrongPasswordException.class);
        verify(repository, never()).delete(linked);
        verifyNoInteractions(passwords, sessions);
    }

    private static Account account(long id, String passwordHash) {
        Account account = new Account("deletion@example.org", passwordHash);
        ReflectionTestUtils.setField(account, "id", id);
        return account;
    }
}
