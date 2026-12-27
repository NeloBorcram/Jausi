package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.TestcontainersConfiguration;
import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;

/** Real PostgreSQL policy round-trip; the service uses only the verified current role and actor. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ThemePolicyPersistenceTest {
    @Autowired ThemePolicyRepository repository;

    @Test
    void defaultsChangeEnforcementAndReleaseAreRevisionedAndAudited() {
        var current = mock(CurrentAccount.class);
        var roles = mock(CurrentRoles.class);
        when(current.id()).thenReturn(41L);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        var service =
                new ThemePolicyService(
                        repository,
                        current,
                        roles,
                        new MockEnvironment().withProperty("jausi.admin.console.enabled", "true"));
        assertThat(service.read()).isEqualTo(new ThemePolicy(null, "DEFAULT", 0));
        assertThat(service.readAdmin().recentChanges()).isEmpty();

        var defaultPolicy = service.change(new ThemePolicy("elegant", "DEFAULT", 0));
        assertThat(defaultPolicy.policy()).isEqualTo(new ThemePolicy("elegant", "DEFAULT", 1));
        assertThat(defaultPolicy.recentChanges()).hasSize(1);
        assertThat(defaultPolicy.recentChanges().getFirst().actorAccountId()).isEqualTo(41L);

        when(current.id()).thenReturn(42L);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
        var forced = service.change(new ThemePolicy("dark", "ENFORCED", 1));
        assertThat(forced.policy()).isEqualTo(new ThemePolicy("dark", "ENFORCED", 2));
        assertThat(forced.recentChanges()).hasSize(2);
        assertThat(forced.recentChanges().getFirst().actorAccountId()).isEqualTo(42L);
        assertThat(service.read()).isEqualTo(forced.policy());
        assertThat(service.change(forced.policy()).recentChanges()).hasSize(2);
        assertThatThrownBy(() -> service.change(new ThemePolicy("light", "DEFAULT", 1)))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        failure ->
                                assertThat(failure.toResponse().getStatusCode())
                                        .isEqualTo(HttpStatus.CONFLICT));

        var released = service.change(new ThemePolicy(null, "DEFAULT", 2));
        assertThat(service.read()).isEqualTo(new ThemePolicy(null, "DEFAULT", 3));
        assertThat(released.recentChanges())
                .extracting(change -> change.policy().revision())
                .containsExactly(3L, 2L, 1L);

        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertThatThrownBy(() -> service.change(new ThemePolicy("classic", "DEFAULT", 3)))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        failure ->
                                assertThat(failure.toResponse().getStatusCode())
                                        .isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(service::readAdmin).isInstanceOf(ApiException.class);
        assertThat(service.read()).isEqualTo(released.policy());
    }
}
