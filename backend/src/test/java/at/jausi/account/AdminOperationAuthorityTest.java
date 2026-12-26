package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AdminActionPolicy.Action;
import at.jausi.account.AdminIdentityMutation.TargetAuthority;
import at.jausi.account.AdminIdentityMutation.TargetState;
import java.util.Set;
import org.junit.jupiter.api.Test;

class AdminOperationAuthorityTest {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String ACTOR_SUBJECT = "synthetic-actor";
    private static final String TARGET_SUBJECT = "synthetic-target";
    private static final String ACTOR_DIGEST =
            "31d133019e19451dade76d9d3b1ca4cfb95a919d4f40368c52a1e935d2a3c4c8";
    private static final String TARGET_DIGEST =
            "b460595881e2b9fcddde29ba647bf96226f60f38f1edf1918c8c9dd72525561a";
    private static final Set<AppRole> USER = Set.of(AppRole.USER);
    private static final Set<AppRole> OWNER = Set.of(AppRole.USER, AppRole.OWNER);
    private static final Set<AppRole> ADMIN = Set.of(AppRole.USER, AppRole.ADMIN);
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final TargetAuthority reader = mock(TargetAuthority.class);
    private final Account account = mock(Account.class);
    private final AdminOperationAuthority authority =
            new AdminOperationAuthority(current, roles, reader);

    @Test
    void distinctEnabledActorAndTargetProveEnoughOwnersWithoutEnumeratingTheRealm() {
        ready(OWNER, OWNER, true);
        var observation = authority.observe(1, 2);
        assertEquals(OWNER, observation.actorRoles());
        assertEquals(OWNER, observation.targetRoles());
        assertEquals(2, observation.confirmedEnabledOwners());
        assertEquals(TARGET_DIGEST, observation.targetBindingDigest());
        assertTrue(observation.permits(Action.SUSPEND, null));
        assertTrue(observation.permits(Action.REVOKE_ROLE, AppRole.OWNER));
    }

    @Test
    void proofIsALowerBoundAndDisabledOwnerDoesNotContribute() {
        ready(OWNER, OWNER, false);
        var observation = authority.observe(1, 2);
        assertEquals(1, observation.confirmedEnabledOwners());
        assertFalse(observation.targetEnabled());
        assertTrue(observation.permits(Action.RESUME, null));
        ready(ADMIN, USER, true);
        observation = authority.observe(1, 2);
        assertEquals(0, observation.confirmedEnabledOwners());
        assertTrue(observation.permits(Action.SUSPEND, null));
    }

    @Test
    void requestedActorCannotSubstituteSessionActorOrTargetSelf() {
        ready(OWNER, USER, true);
        unavailable(() -> authority.observe(4, 2));
        unavailable(() -> authority.observe(1, 1));
        unavailable(() -> authority.observe(1, 0));
        when(account.isLinked()).thenReturn(false);
        unavailable(() -> authority.observe(1, 2));
        verifyNoInteractions(reader);
    }

    @Test
    void missingFreshPrivilegesNeverReadsAnotherAccount() {
        ready(USER, OWNER, true);
        unavailable(() -> authority.observe(1, 2));
        verifyNoInteractions(reader);
    }

    @Test
    void providerDisabledActorOrMissingSessionOrMismatchedBindingCannotAuthorize() {
        ready(OWNER, OWNER, true);
        when(reader.read(1)).thenReturn(actor(OWNER, false, false));
        unavailable(() -> authority.observe(1, 2));
        when(reader.read(1)).thenReturn(actor(OWNER, true, true));
        unavailable(() -> authority.observe(1, 2));
        when(reader.read(1)).thenReturn(actor(OWNER, true, false));
        when(account.matchesIdentity(ISSUER, ACTOR_SUBJECT)).thenReturn(false);
        unavailable(() -> authority.observe(1, 2));
    }

    @Test
    void roleLostDuringReadIsNeverRestoredFromAnotherSource() {
        ready(OWNER, OWNER, true);
        when(roles.sensitiveRoles()).thenReturn(OWNER, USER);
        var observation = authority.observe(1, 2);
        assertEquals(USER, observation.actorRoles());
        assertEquals(1, observation.confirmedEnabledOwners());
        assertFalse(observation.permits(Action.SUSPEND, null));

        when(roles.sensitiveRoles()).thenReturn(OWNER);
        when(reader.read(1)).thenReturn(actor(USER, true, false));
        observation = authority.observe(1, 2);
        assertEquals(USER, observation.actorRoles());
        assertFalse(observation.permits(Action.REVOKE_ROLE, AppRole.OWNER));
    }

    @Test
    void duplicatesOrMalformedAuthoritativeIdentitiesFailClosed() {
        ready(OWNER, OWNER, true);
        when(reader.read(2))
                .thenReturn(new TargetState(2, ACTOR_SUBJECT, ACTOR_DIGEST, true, OWNER, false));
        unavailable(() -> authority.observe(1, 2));
        when(reader.read(2))
                .thenReturn(new TargetState(2, TARGET_SUBJECT, "invalid", true, OWNER, false));
        unavailable(() -> authority.observe(1, 2));
        when(reader.read(2))
                .thenReturn(new TargetState(3, TARGET_SUBJECT, TARGET_DIGEST, true, OWNER, false));
        unavailable(() -> authority.observe(1, 2));
    }

    @Test
    void laterObservationReadsAgainAndRejectsChangedSessionIdentity() {
        ready(OWNER, OWNER, true);
        assertEquals(2, authority.observe(1, 2).confirmedEnabledOwners());
        assertEquals(2, authority.observe(1, 2).confirmedEnabledOwners());
        verify(reader, times(2)).read(1);
        verify(reader, times(2)).read(2);
        Account changed = mock(Account.class);
        when(changed.getId()).thenReturn(9L);
        when(current.get()).thenReturn(account, changed);
        unavailable(() -> authority.observe(1, 2));
    }

    private void ready(Set<AppRole> actorRoles, Set<AppRole> targetRoles, boolean targetEnabled) {
        when(current.get()).thenReturn(account);
        when(account.getId()).thenReturn(1L);
        when(account.isLinked()).thenReturn(true);
        when(account.matchesIdentity(ISSUER, ACTOR_SUBJECT)).thenReturn(true);
        when(roles.sensitiveRoles()).thenReturn(actorRoles);
        when(reader.read(1)).thenReturn(actor(actorRoles, true, false));
        when(reader.read(2))
                .thenReturn(
                        new TargetState(
                                2,
                                TARGET_SUBJECT,
                                TARGET_DIGEST,
                                targetEnabled,
                                targetRoles,
                                false));
    }

    private static TargetState actor(Set<AppRole> actorRoles, boolean enabled, boolean noSessions) {
        return new TargetState(1, ACTOR_SUBJECT, ACTOR_DIGEST, enabled, actorRoles, noSessions);
    }

    private static void unavailable(Runnable read) {
        var failure = assertThrows(IllegalStateException.class, read::run);
        assertEquals("Administrative authority unavailable", failure.getMessage());
    }
}
