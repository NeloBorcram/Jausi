package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;

class LinkedAccountDeletionTest {
    private static final long ID = 42;
    private static final String ISSUER = "https://identity.example.org/realms/test";
    private static final String SUBJECT = "subject-a";
    private final LinkedAccountDeletion.Target target =
            new LinkedAccountDeletion.Target(ID, ISSUER, SUBJECT);
    private final LinkedAccountDeletion.Store store = mock(LinkedAccountDeletion.Store.class);
    private final LinkedAccountDeletion.IdentityRemoval removal =
            mock(LinkedAccountDeletion.IdentityRemoval.class);
    private final LinkedAccountDeletion deletion = new LinkedAccountDeletion(store, removal);

    @Test
    void durableBeginThenConfirmedIdentityAbsenceThenComplete() {
        when(store.begin(ID, ISSUER, SUBJECT)).thenReturn(Optional.of(target));
        when(removal.removeAndConfirmAbsent(target)).thenReturn(true);
        assertThat(deletion.process(ID, ISSUER, SUBJECT))
                .isEqualTo(LinkedAccountDeletion.Result.COMPLETE);
        var sequence = inOrder(store, removal);
        sequence.verify(store).begin(ID, ISSUER, SUBJECT);
        sequence.verify(removal).removeAndConfirmAbsent(target);
        sequence.verify(store).complete(target);
    }

    @Test
    void missingOrUnmatchedTargetNeverRemovesRemoteIdentity() {
        when(store.begin(ID, ISSUER, SUBJECT)).thenReturn(Optional.empty());
        assertThat(deletion.process(ID, ISSUER, SUBJECT))
                .isEqualTo(LinkedAccountDeletion.Result.NOT_FOUND_OR_UNAVAILABLE);
        when(store.begin(ID, ISSUER, SUBJECT))
                .thenReturn(Optional.of(new LinkedAccountDeletion.Target(ID, ISSUER, "other")));
        assertThat(deletion.process(ID, ISSUER, SUBJECT))
                .isNotEqualTo(LinkedAccountDeletion.Result.COMPLETE);
        verifyNoInteractions(removal);
    }

    @Test
    void noConfirmedAbsenceLeavesPendingAndRetryCanComplete() {
        when(store.begin(ID, ISSUER, SUBJECT)).thenReturn(Optional.of(target));
        when(removal.removeAndConfirmAbsent(target)).thenReturn(false, true);
        assertThat(deletion.process(ID, ISSUER, SUBJECT))
                .isEqualTo(LinkedAccountDeletion.Result.PENDING);
        verify(store, never()).complete(target);
        assertThat(deletion.process(ID, ISSUER, SUBJECT))
                .isEqualTo(LinkedAccountDeletion.Result.COMPLETE);
        verify(store).complete(target);
    }

    @Test
    void providerExceptionLeavesPending() {
        when(store.begin(ID, ISSUER, SUBJECT)).thenReturn(Optional.of(target));
        when(removal.removeAndConfirmAbsent(target)).thenThrow(new IllegalStateException("outage"));
        assertThat(deletion.process(ID, ISSUER, SUBJECT))
                .isEqualTo(LinkedAccountDeletion.Result.PENDING);
        verify(store, never()).complete(target);
    }

    @Test
    void invalidIdentityNeverTouchesStoreOrProvider() {
        assertThat(deletion.process(0, ISSUER, SUBJECT))
                .isNotEqualTo(LinkedAccountDeletion.Result.COMPLETE);
        assertThat(deletion.process(ID, null, SUBJECT))
                .isNotEqualTo(LinkedAccountDeletion.Result.COMPLETE);
        assertThat(deletion.process(ID, ISSUER, " "))
                .isNotEqualTo(LinkedAccountDeletion.Result.COMPLETE);
        verifyNoInteractions(store, removal);
    }

    @Test
    void storageFailureMustNotBeReportedAsSuccessfulCompletion() {
        when(store.begin(ID, ISSUER, SUBJECT)).thenReturn(Optional.of(target));
        when(removal.removeAndConfirmAbsent(target)).thenReturn(true);
        org.mockito.Mockito.doThrow(new IllegalStateException("storage unavailable"))
                .when(store)
                .complete(target);
        assertThatThrownBy(() -> deletion.process(ID, ISSUER, SUBJECT))
                .isInstanceOf(IllegalStateException.class);
    }
}
