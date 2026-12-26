package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

class AccountWriteLockTest {
    private final AccountRepository repository = mock(AccountRepository.class);
    private final AccountWriteLock lock = new AccountWriteLock(repository);

    @Test
    void locksExistingAccountAndReturnsOnlySuccess() {
        when(repository.findByIdForUpdate(42L)).thenReturn(Optional.of(mock(Account.class)));
        assertThat(lock.acquire(42L)).isTrue();
        verify(repository).findByIdForUpdate(42L);
    }

    @Test
    void missingOrInvalidAccountCannotBeLocked() {
        assertThat(lock.acquire(0L)).isFalse();
        verifyNoInteractions(repository);
        when(repository.findByIdForUpdate(42L)).thenReturn(Optional.empty());
        assertThat(lock.acquire(42L)).isFalse();
        verify(repository).findByIdForUpdate(42L);
    }

    @Test
    void lockRequiresTheCallingTransactionToRemainHeld() throws NoSuchMethodException {
        var transaction =
                AccountWriteLock.class
                        .getMethod("acquire", long.class)
                        .getAnnotation(Transactional.class);
        assertThat(transaction.propagation()).isEqualTo(Propagation.MANDATORY);
    }
}
