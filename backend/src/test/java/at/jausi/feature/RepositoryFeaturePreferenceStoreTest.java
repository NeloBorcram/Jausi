package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.env.MockEnvironment;

/**
 * Repository interaction guarantees only; PostgreSQL locking/rollback require integration tests.
 */
class RepositoryFeaturePreferenceStoreTest {
    private static final long ACCOUNT = 41L;
    private static final String FEATURE = "developer-preview";
    private final FeaturePreferenceRepository repository = mock(FeaturePreferenceRepository.class);
    private final RepositoryFeaturePreferenceStore store =
            new RepositoryFeaturePreferenceStore(repository);

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void readsOnlyTheRequestedAccountsRegisteredBoolean(boolean enabled) {
        when(repository.choices(ACCOUNT)).thenReturn(List.of(choice(FEATURE, enabled)));
        var result = store.read(ACCOUNT);
        assertThat(result).containsExactlyEntriesOf(Map.of(FEATURE, enabled));
        assertThatThrownBy(() -> result.put(FEATURE, !enabled))
                .isInstanceOf(UnsupportedOperationException.class);
        verify(repository).choices(ACCOUNT);
        verifyNoMoreInteractions(repository);
    }

    @Test
    void anEmptyOwnPreferenceSetIsAValidSnapshot() {
        when(repository.choices(ACCOUNT)).thenReturn(List.of());
        assertThat(store.read(ACCOUNT)).isEmpty();
        verify(repository).choices(ACCOUNT);
        verifyNoMoreInteractions(repository);
    }

    @Test
    void malformedOrExcessiveRowsNeverBecomeAPreference() {
        var payloads = new ArrayList<List<FeaturePreferenceRepository.Choice>>();
        payloads.add(null);
        payloads.add(Arrays.asList((FeaturePreferenceRepository.Choice) null));
        payloads.add(List.of(choice("admin-console", true)));
        payloads.add(List.of(choice(null, true)));
        payloads.add(List.of(choice(FEATURE, null)));
        payloads.add(List.of(choice(FEATURE, true), choice(FEATURE, false)));
        for (var payload : payloads) {
            when(repository.choices(ACCOUNT)).thenReturn(payload);
            assertThatThrownBy(() -> store.read(ACCOUNT))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessage("Feature preference persistence unavailable")
                    .hasNoCause();
        }
        verify(repository, never()).lockParent(anyLong());
        verify(repository, never()).upsert(anyLong(), anyString(), anyBoolean());
    }

    @ParameterizedTest
    @ValueSource(longs = {0, -1, Long.MIN_VALUE})
    void invalidAccountCannotReadLockOrWrite(long accountId) {
        assertThatThrownBy(() -> store.read(accountId)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> store.write(accountId, FEATURE, false))
                .isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(repository);
    }

    @Test
    void invalidFeatureCannotAcquireALockOrWrite() {
        for (String feature :
                Arrays.asList(
                        null, "", "admin-console", "inventory-detailed", "developer-preview ")) {
            assertThatThrownBy(() -> store.write(ACCOUNT, feature, true))
                    .isInstanceOf(IllegalStateException.class);
        }
        verifyNoInteractions(repository);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void locksTheExactParentBeforeOneUpsertOfTheExplicitValue(boolean enabled) {
        when(repository.lockParent(ACCOUNT)).thenReturn(Optional.of(ACCOUNT));
        when(repository.upsert(ACCOUNT, FEATURE, enabled)).thenReturn(1);
        store.write(ACCOUNT, FEATURE, enabled);
        var sequence = inOrder(repository);
        sequence.verify(repository).lockParent(ACCOUNT);
        sequence.verify(repository).upsert(ACCOUNT, FEATURE, enabled);
        sequence.verifyNoMoreInteractions();
    }

    @Test
    void missingWrongOrMalformedParentCannotReachTheUpsert() {
        for (Optional<Long> parent :
                Arrays.<Optional<Long>>asList(Optional.empty(), Optional.of(99L), null)) {
            when(repository.lockParent(ACCOUNT)).thenReturn(parent);
            assertThatThrownBy(() -> store.write(ACCOUNT, FEATURE, false))
                    .isInstanceOf(RuntimeException.class);
        }
        verify(repository, never()).choices(anyLong());
        verify(repository, never()).upsert(anyLong(), anyString(), anyBoolean());
    }

    @ParameterizedTest
    @ValueSource(ints = {-1, 0, 2})
    void anUpsertMustConfirmExactlyOneAffectedRow(int affectedRows) {
        when(repository.lockParent(ACCOUNT)).thenReturn(Optional.of(ACCOUNT));
        when(repository.upsert(ACCOUNT, FEATURE, false)).thenReturn(affectedRows);
        assertThatThrownBy(() -> store.write(ACCOUNT, FEATURE, false))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Feature preference persistence unavailable")
                .hasNoCause();
        verify(repository).lockParent(ACCOUNT);
        verify(repository).upsert(ACCOUNT, FEATURE, false);
        verifyNoMoreInteractions(repository);
    }

    @Test
    void serviceHidesRepositoryReadDetailsAndCannotEnableAFeatureOnFailure() {
        when(repository.choices(ACCOUNT))
                .thenThrow(
                        new DataAccessResourceFailureException(
                                "synthetic-private-database-detail"));
        var service = service();
        assertThat(service.enabled(FEATURE)).isFalse();
        assertUnavailable(service::read);
    }

    @Test
    void serviceHidesLockFailureDetailsWithoutAttemptingAnUpsert() {
        when(repository.choices(ACCOUNT)).thenReturn(List.of());
        when(repository.lockParent(ACCOUNT))
                .thenThrow(
                        new DataAccessResourceFailureException(
                                "synthetic-private-database-detail"));
        var service = service();
        assertUnavailable(() -> service.change(FEATURE, false));
        verify(repository, never()).upsert(anyLong(), anyString(), anyBoolean());
    }

    private static FeaturePreferenceRepository.Choice choice(String key, Boolean enabled) {
        return new FeaturePreferenceRepository.Choice() {
            @Override
            public String getFeatureKey() {
                return key;
            }

            @Override
            public Boolean getEnabled() {
                return enabled;
            }
        };
    }

    private FeaturePreferencesService service() {
        var current = mock(CurrentAccount.class);
        var roles = mock(CurrentRoles.class);
        when(current.id()).thenReturn(ACCOUNT);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        var environment =
                new MockEnvironment()
                        .withProperty("jausi.features.controls.enabled", "true")
                        .withProperty("jausi.features.controls.environment", "STAGING")
                        .withProperty("jausi.features.controls.protected-staging", "true")
                        .withProperty(
                                "jausi.features.controls.developer-preview.visibility",
                                "VISIBLE_TOGGLEABLE")
                        .withProperty(
                                "jausi.features.controls.developer-preview.exposure-approved",
                                "true")
                        .withProperty(
                                "jausi.features.controls.developer-preview.security-approved",
                                "true")
                        .withProperty(
                                "jausi.features.controls.developer-preview.privacy-approved",
                                "true");
        return new FeaturePreferencesService(
                current,
                roles,
                new FeaturePolicy(
                        false,
                        Map.of(FEATURE, new FeaturePolicy.Rule(FeaturePolicy.Mode.ALL, Set.of()))),
                store,
                environment);
    }

    private static void assertUnavailable(
            org.assertj.core.api.ThrowableAssert.ThrowingCallable operation) {
        assertThatThrownBy(operation)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> {
                            assertThat(error.toResponse().getStatusCode().value()).isEqualTo(503);
                            assertThat(error)
                                    .hasMessageNotContaining("synthetic-private-database-detail")
                                    .hasNoCause();
                        });
    }
}
