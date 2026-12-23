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
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

/** Replacement is an explicit, verified migration, never automatic e-mail linking. */
class IdentityReplacementServiceTest {
    private static final String OLD_EMAIL = "old@test.invalid";
    private static final String NEW_EMAIL = "verified@example.org";
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String SUBJECT = "replacement-subject";
    private static final long ACCOUNT_ID = 42L;

    private final AccountRepository repository = mock(AccountRepository.class);
    private final IdentityAccountService service = new IdentityAccountService(repository);

    @Test
    void explicitVerifiedReplacementPreservesAccountIdAndProfileAndRetiresPassword() {
        Account legacy = legacyAccount();
        when(repository.findByIdForUpdate(ACCOUNT_ID)).thenReturn(Optional.of(legacy));
        when(repository.saveAndFlush(legacy)).thenReturn(legacy);

        Account migrated =
                service.resolve(
                        ISSUER, SUBJECT, "  VERIFIED@example.org ", true, ACCOUNT_ID, NEW_EMAIL);

        assertSame(legacy, migrated);
        assertEquals(ACCOUNT_ID, migrated.getId().longValue());
        assertEquals("moehrchen", migrated.getAvatar());
        assertEquals(NEW_EMAIL, migrated.getEmail());
        assertTrue(migrated.matchesIdentity(ISSUER, SUBJECT));
        assertNull(migrated.getPasswordHash());
        verify(repository).saveAndFlush(legacy);
    }

    @Test
    void verifiedReplacementWithoutLegacyProofCannotClaimLegacyAccount() {
        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, NEW_EMAIL, true, null, NEW_EMAIL));

        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void verifiedButDifferentFromIntendedReplacementDoesNotChangeAccount() {
        Account legacy = legacyAccount();
        when(repository.findByIdForUpdate(ACCOUNT_ID)).thenReturn(Optional.of(legacy));

        assertThrows(
                OAuth2AuthenticationException.class,
                () ->
                        service.resolve(
                                ISSUER, SUBJECT, "wrong@example.org", true, ACCOUNT_ID, NEW_EMAIL));

        assertEquals(OLD_EMAIL, legacy.getEmail());
        assertEquals("test-hash", legacy.getPasswordHash());
        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void replacementRequiresVerifiedIdentityEvenWithLegacyProof() {
        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, NEW_EMAIL, false, ACCOUNT_ID, NEW_EMAIL));

        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void replacementCannotClaimAnotherLegacyAccountsEmail() {
        Account legacy = legacyAccount();
        when(repository.findByIdForUpdate(ACCOUNT_ID)).thenReturn(Optional.of(legacy));
        Account other = new Account(NEW_EMAIL, "other-hash");
        ReflectionTestUtils.setField(other, "id", ACCOUNT_ID + 1);
        when(repository.existsByEmail(NEW_EMAIL)).thenReturn(true);
        when(repository.findByEmail(NEW_EMAIL)).thenReturn(Optional.of(other));

        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, NEW_EMAIL, true, ACCOUNT_ID, NEW_EMAIL));

        assertEquals(OLD_EMAIL, legacy.getEmail());
        assertEquals("test-hash", legacy.getPasswordHash());
        assertEquals(NEW_EMAIL, other.getEmail());
        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    @Test
    void replacementCannotMergeIntoAnExistingOidcAccount() {
        Account other = new Account(NEW_EMAIL, null);
        ReflectionTestUtils.setField(other, "id", ACCOUNT_ID + 1);
        other.linkIdentity(ISSUER, SUBJECT);
        when(repository.findByOidcIssuerAndOidcSubject(ISSUER, SUBJECT))
                .thenReturn(Optional.of(other));

        assertThrows(
                OAuth2AuthenticationException.class,
                () -> service.resolve(ISSUER, SUBJECT, NEW_EMAIL, true, ACCOUNT_ID, NEW_EMAIL));

        verify(repository, never()).saveAndFlush(any(Account.class));
    }

    private Account legacyAccount() {
        Account account = new Account(OLD_EMAIL, "test-hash");
        ReflectionTestUtils.setField(account, "id", ACCOUNT_ID);
        account.setAvatar("moehrchen");
        return account;
    }
}
