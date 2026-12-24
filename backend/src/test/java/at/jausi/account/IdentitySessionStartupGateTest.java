package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * Default-rejecting status source must not silently lock out migrations after strict activation.
 */
class IdentitySessionStartupGateTest {
    @Test
    void strictModeCannotStartWithPlaceholderStatusSource() {
        CurrentAccount current =
                new CurrentAccount(
                        mock(AccountRepository.class),
                        new FailClosedIdentitySessionStatus(),
                        mock(AdminActionLedgerRepository.class));
        ReflectionTestUtils.setField(current, "identityEnabled", true);
        ReflectionTestUtils.setField(current, "strictSessionValidation", true);
        assertThatThrownBy(current::validateConfiguration)
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void existingDefaultConfigurationCanStartWithoutLiveStatusResolver() {
        CurrentAccount current =
                new CurrentAccount(
                        mock(AccountRepository.class),
                        new FailClosedIdentitySessionStatus(),
                        mock(AdminActionLedgerRepository.class));
        ReflectionTestUtils.setField(current, "identityEnabled", true);
        ReflectionTestUtils.setField(current, "strictSessionValidation", false);
        assertThatCode(current::validateConfiguration).doesNotThrowAnyException();
    }

    @Test
    void configuredStatusSourceAllowsStrictModeStartup() {
        CurrentAccount current =
                new CurrentAccount(
                        mock(AccountRepository.class),
                        mock(IdentitySessionStatus.class),
                        mock(AdminActionLedgerRepository.class));
        ReflectionTestUtils.setField(current, "identityEnabled", true);
        ReflectionTestUtils.setField(current, "strictSessionValidation", true);
        assertThatCode(current::validateConfiguration).doesNotThrowAnyException();
    }
}
