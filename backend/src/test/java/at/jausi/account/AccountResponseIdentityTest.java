package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** AUTH-04/06: the session exposes the business identity independently of its email. */
class AccountResponseIdentityTest {
    @Test
    void responseKeepsTheBusinessIdAcrossAnEmailChange() {
        Account before = new Account("first@example.org", null);
        Account after = new Account("second@example.org", null);
        ReflectionTestUtils.setField(before, "id", 41L);
        ReflectionTestUtils.setField(after, "id", 41L);

        assertThat(AccountController.AccountResponse.of(before).accountId()).isEqualTo("41");
        assertThat(AccountController.AccountResponse.of(after).accountId()).isEqualTo("41");
        assertThat(AccountController.AccountResponse.of(after).email())
                .isEqualTo("second@example.org");
    }

    @Test
    void reusedEmailDoesNotReuseTheBusinessIdentity() {
        Account before = new Account("same@example.org", null);
        Account after = new Account("same@example.org", null);
        ReflectionTestUtils.setField(before, "id", 41L);
        ReflectionTestUtils.setField(after, "id", 42L);

        assertThat(AccountController.AccountResponse.of(before).accountId())
                .isNotEqualTo(AccountController.AccountResponse.of(after).accountId());
    }
}
