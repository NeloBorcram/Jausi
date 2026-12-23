package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.test.util.ReflectionTestUtils;

class IdentityAccountServiceTest {
    private static final String EMAIL = "legacy@example.org";
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String SUBJECT = "test-subject";
    private static final long ACCOUNT_ID = 42L;

    private final AccountRepository repository = mock(AccountRepository.class);
    private final IdentityAccountService service = new IdentityAccountService(repository);

    @Test
    void matchingVerifiedEmailAloneDoesNotLinkLegacyAccount() {
        when(repository.existsByEmail(EMAIL)).thenReturn(true);

        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, EMAIL, true, null));

        verify(repository, never()).findByIdForUpdate(any());
        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void unverifiedEmailIsRejectedEvenWithMigrationProof() {
        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, EMAIL, false, ACCOUNT_ID));

        verifyNoInteractions(repository);
    }

    @Test
    void authenticatedMigrationPreservesAccountIdAndProfileAndRetiresPassword() {
        Account legacy = legacyAccount();
        when(repository.findByIdForUpdate(ACCOUNT_ID)).thenReturn(Optional.of(legacy));
        when(repository.saveAndFlush(legacy)).thenReturn(legacy);

        Account migrated = service.resolve(ISSUER, SUBJECT, EMAIL, true, ACCOUNT_ID);

        assertSame(legacy, migrated);
        assertEquals(ACCOUNT_ID, migrated.getId().longValue());
        assertEquals("moehrchen", migrated.getAvatar());
        assertEquals(EMAIL, migrated.getEmail());
        assertTrue(migrated.matchesIdentity(ISSUER, SUBJECT));
        assertNull(migrated.getPasswordHash());
        verify(repository).saveAndFlush(legacy);
    }

    @Test
    void migrationCannotLinkAPreviouslyLinkedAccountToAnotherSubject() {
        Account legacy = legacyAccount();
        legacy.linkIdentity(ISSUER, "original-subject");
        when(repository.findByIdForUpdate(ACCOUNT_ID)).thenReturn(Optional.of(legacy));

        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, EMAIL, true, ACCOUNT_ID));

        assertTrue(legacy.matchesIdentity(ISSUER, "original-subject"));
        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void migrationWithDifferentVerifiedEmailDoesNotMutateLegacyAccount() {
        Account legacy = legacyAccount();
        when(repository.findByIdForUpdate(ACCOUNT_ID)).thenReturn(Optional.of(legacy));

        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, "other@example.org", true, ACCOUNT_ID));

        assertEquals("test-hash", legacy.getPasswordHash());
        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void returningIdentityUsesExistingAccountWithoutCreatingAnother() {
        Account linked = legacyAccount();
        linked.linkIdentity(ISSUER, SUBJECT);
        when(repository.findByOidcIssuerAndOidcSubject(ISSUER, SUBJECT))
                .thenReturn(Optional.of(linked));

        assertSame(linked, service.resolve(ISSUER, SUBJECT, EMAIL, true, null));

        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void changedEmailCannotSilentlyReassignExistingIdentity() {
        Account linked = legacyAccount();
        linked.linkIdentity(ISSUER, SUBJECT);
        when(repository.findByOidcIssuerAndOidcSubject(ISSUER, SUBJECT))
                .thenReturn(Optional.of(linked));

        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, "other@example.org", true, null));

        assertEquals(EMAIL, linked.getEmail());
        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    private Account legacyAccount() {
        Account account = new Account(EMAIL, "test-hash");
        ReflectionTestUtils.setField(account, "id", ACCOUNT_ID);
        account.setAvatar("moehrchen");
        return account;
    }
}
