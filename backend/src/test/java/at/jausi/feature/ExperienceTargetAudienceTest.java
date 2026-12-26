package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import at.jausi.web.ApiException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.LongStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;

/** Targeted audiences are deny-by-default presentation hints, never identity roles. */
class ExperienceTargetAudienceTest {
    private static final String CATALOG = "starter-catalog";
    private static final String VARIANTS = "starter-variants";
    private static final long ACTOR = 41L;
    private static final long REVISION = 7L;
    private static final Instant ACTIVATED = Instant.parse("2026-12-24T12:00:00Z");
    private static final String TARGETS = "jausi.experience.targets.";
    private static final String CONTROLS = "jausi.features.controls.";

    private final MockEnvironment environment = new MockEnvironment();
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final ExperienceFlagStore store = mock(ExperienceFlagStore.class);

    @BeforeEach
    void configure() {
        environment.setProperty("jausi.experience.controls.enabled", "true");
        environment.setProperty(CONTROLS + "environment", "STAGING");
        environment.setProperty(CONTROLS + "protected-staging", "true");
        environment.setProperty("jausi.admin.console.enabled", "true");
        environment.setProperty("jausi.admin.users.enabled", "true");
        environment.setProperty("jausi.admin.audit.enabled", "true");
        environment.setProperty(TARGETS + "enabled", "true");
        for (String prerequisite :
                List.of("exposure-approved", "security-approved", "privacy-approved")) {
            environment.setProperty(TARGETS + prerequisite, "true");
            environment.setProperty(CONTROLS + CATALOG + "." + prerequisite, "true");
            environment.setProperty(CONTROLS + VARIANTS + "." + prerequisite, "true");
        }
        when(account.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.ADMIN));
    }

    @Test
    void selectedAndBetaAreIndependentAndMembershipIsReevaluatedOnEveryRequest() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        when(store.read(CATALOG)).thenReturn(setting(CATALOG, ExperienceAudience.BETA));
        when(store.read(VARIANTS)).thenReturn(setting(VARIANTS, ExperienceAudience.SELECTED));

        var service = service(false);
        when(store.betaMember(CATALOG, ACTOR, REVISION)).thenReturn(true, false);
        when(store.selected(VARIANTS, ACTOR, REVISION)).thenReturn(false, true);

        assertThat(service.exposure(ACTOR))
                .containsEntry(CATALOG, true)
                .containsEntry(VARIANTS, false);
        assertThat(service.exposure(ACTOR))
                .containsEntry(CATALOG, false)
                .containsEntry(VARIANTS, true);
        verify(store, never()).selected(CATALOG, ACTOR, REVISION);
        verify(store, never()).betaMember(VARIANTS, ACTOR, REVISION);
    }

    @Test
    void rolesDoNotGrantBetaOrSelectedMembershipAndUnavailableLookupsFailClosed() {
        when(store.read(CATALOG)).thenReturn(setting(CATALOG, ExperienceAudience.BETA));
        when(store.read(VARIANTS)).thenReturn(setting(VARIANTS, ExperienceAudience.SELECTED));
        var service = service(false);
        for (AppRole elevated : List.of(AppRole.DEV, AppRole.ADMIN, AppRole.OWNER)) {
            when(roles.roles()).thenReturn(Set.of(AppRole.USER, elevated));
            assertThat(service.enabled(CATALOG, ACTOR)).isFalse();
            assertThat(service.enabled(VARIANTS, ACTOR)).isFalse();
        }
        when(store.betaMember(CATALOG, ACTOR, REVISION))
                .thenThrow(new IllegalStateException("Roster unavailable"));
        when(store.selected(VARIANTS, ACTOR, REVISION))
                .thenThrow(new IllegalStateException("Targets unavailable"));
        assertThat(service.enabled(CATALOG, ACTOR)).isFalse();
        assertThat(service.enabled(VARIANTS, ACTOR)).isFalse();
    }

    @Test
    void eachTargetApprovalIsIndependentOfExistingFeatureApprovals() {
        when(store.read(CATALOG)).thenReturn(setting(CATALOG, ExperienceAudience.BETA));
        when(store.read(VARIANTS)).thenReturn(setting(VARIANTS, ExperienceAudience.SELECTED));
        when(store.betaMember(CATALOG, ACTOR, REVISION)).thenReturn(true);
        when(store.selected(VARIANTS, ACTOR, REVISION)).thenReturn(true);
        var service = service(false);

        for (String gate :
                List.of("enabled", "exposure-approved", "security-approved", "privacy-approved")) {
            for (String invalid : List.of("false", "TRUE", " true", "")) {
                environment.setProperty(TARGETS + gate, invalid);
                assertThat(service.enabled(CATALOG, ACTOR)).isFalse();
                assertThat(service.enabled(VARIANTS, ACTOR)).isFalse();
                assertDenied(service::readBeta);
                assertDenied(() -> service.changeBeta(0L, List.of(ACTOR)));
            }
            environment.setProperty(TARGETS + gate, "true");
        }
        assertThat(service.enabled(CATALOG, ACTOR)).isTrue();
        assertThat(service.enabled(VARIANTS, ACTOR)).isTrue();

        environment.setProperty(CONTROLS + CATALOG + ".exposure-approved", "false");
        assertThat(service.enabled(CATALOG, ACTOR)).isFalse();
        assertThat(service.enabled(VARIANTS, ACTOR)).isTrue();
        assertThat(service(true).enabled(VARIANTS, ACTOR)).isFalse();
        assertDenied(service(true)::readBeta);
        environment.setProperty(CONTROLS + "environment", "PRODUCTION");
        assertThat(service.enabled(VARIANTS, ACTOR)).isFalse();
        assertDenied(() -> service.changeBeta(0L, List.of(ACTOR)));
    }

    @Test
    void invalidSessionCannotUseTargetedAudienceEvenWhenMembershipIsPresent() {
        when(store.read(CATALOG)).thenReturn(setting(CATALOG, ExperienceAudience.BETA));
        when(store.betaMember(CATALOG, ACTOR, REVISION)).thenReturn(true);
        var service = service(false);
        assertThat(service.enabled(CATALOG, ACTOR + 1)).isFalse();
        when(roles.roles()).thenReturn(Set.of(AppRole.ADMIN));
        assertThat(service.enabled(CATALOG, ACTOR)).isFalse();
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        when(account.id()).thenReturn(ACTOR, ACTOR + 1);
        assertThat(service.enabled(CATALOG, ACTOR)).isFalse();
    }

    @Test
    void privilegedTargetManagementRequiresAllIndependentAdminGatesAndUserRole() {
        var service = service(false);
        for (String gate :
                List.of(
                        "jausi.admin.console.enabled",
                        "jausi.admin.users.enabled",
                        "jausi.admin.audit.enabled")) {
            for (String invalid : List.of("false", "TRUE", "")) {
                environment.setProperty(gate, invalid);
                assertDenied(service::readBeta);
                assertDenied(() -> service.changeBeta(0L, List.of(ACTOR)));
                assertDenied(
                        () ->
                                service.change(
                                        CATALOG, ExperienceAudience.SELECTED, 0L, List.of(ACTOR)));
                assertDenied(() -> service.change(CATALOG, ExperienceAudience.BETA, 0L));
            }
            environment.setProperty(gate, "true");
        }
        for (Set<AppRole> insufficient :
                List.of(
                        Set.of(AppRole.USER),
                        Set.of(AppRole.USER, AppRole.MODERATOR),
                        Set.of(AppRole.USER, AppRole.DEV),
                        Set.of(AppRole.ADMIN))) {
            when(roles.roles()).thenReturn(insufficient);
            assertDenied(service::readBeta);
            assertDenied(() -> service.changeBeta(0L, List.of(ACTOR)));
            assertDenied(
                    () ->
                            service.change(
                                    CATALOG, ExperienceAudience.SELECTED, 0L, List.of(ACTOR)));
        }
        verifyNoInteractions(store);
    }

    @Test
    void adminReadOmitsSelectedMembershipUnlessTargetManagementIsApproved() {
        var selected = setting(CATALOG, ExperienceAudience.SELECTED);
        when(store.read(CATALOG)).thenReturn(selected);
        when(store.read(VARIANTS)).thenReturn(setting(VARIANTS, ExperienceAudience.NONE));
        when(store.targetIds(CATALOG)).thenReturn(List.of(19L, 83L));
        var service = service(false);
        environment.setProperty("jausi.admin.users.enabled", "false");
        assertThat(service.readAdmin()).contains(selected);
        verify(store, never()).targetIds(CATALOG);
        environment.setProperty("jausi.admin.users.enabled", "true");
        assertThat(service.readAdmin())
                .contains(
                        new ExperienceFlagStore.Setting(
                                CATALOG,
                                ExperienceAudience.SELECTED,
                                REVISION,
                                ACTIVATED,
                                List.of(19L, 83L)));
    }

    @Test
    void adminChangesUseSessionActorCanonicalTargetsAndExplicitRevision() {
        var roster = new ExperienceFlagStore.BetaRoster(8L, List.of(19L, 83L));
        var selected =
                new ExperienceFlagStore.Setting(
                        CATALOG,
                        ExperienceAudience.SELECTED,
                        8L,
                        ACTIVATED,
                        List.of(19L, 83L));
        when(store.readBeta()).thenReturn(new ExperienceFlagStore.BetaRoster(7L, List.of()));
        when(store.changeBeta(7L, List.of(19L, 83L), ACTOR)).thenReturn(roster);
        when(store.change(CATALOG, ExperienceAudience.SELECTED, 7L, ACTOR, List.of(19L, 83L)))
                .thenReturn(selected);
        when(store.targetIds(CATALOG)).thenReturn(List.of(19L, 83L));
        var service = service(false);
        assertThat(service.readBeta()).isEqualTo(new ExperienceFlagStore.BetaRoster(7L, List.of()));
        assertThat(service.changeBeta(7L, List.of(83L, 19L))).isEqualTo(roster);
        assertThat(service.change(CATALOG, ExperienceAudience.SELECTED, 7L, List.of(83L, 19L)))
                .isEqualTo(selected);
        verify(store).changeBeta(7L, List.of(19L, 83L), ACTOR);
        verify(store).change(CATALOG, ExperienceAudience.SELECTED, 7L, ACTOR, List.of(19L, 83L));
    }

    @Test
    void rejectsMalformedTargetIdsAndAudienceMismatchBeforeStorage() {
        var service = service(false);
        var invalid = new ArrayList<List<Long>>();
        invalid.add(null);
        invalid.add(Arrays.asList(19L, null));
        invalid.add(List.of(0L));
        invalid.add(List.of(-1L));
        invalid.add(List.of(9007199254740992L));
        invalid.add(List.of(19L, 19L));
        invalid.add(LongStream.rangeClosed(1L, 101L).boxed().toList());
        for (List<Long> ids : invalid) {
            assertBadRequest(() -> service.changeBeta(7L, ids));
            assertBadRequest(() -> service.change(CATALOG, ExperienceAudience.SELECTED, 7L, ids));
        }
        assertBadRequest(() -> service.change(CATALOG, ExperienceAudience.SELECTED, 7L));
        for (ExperienceAudience other :
                List.of(ExperienceAudience.NONE, ExperienceAudience.ALL, ExperienceAudience.BETA)) {
            assertBadRequest(() -> service.change(CATALOG, other, 7L, List.of(19L)));
        }
        assertBadRequest(() -> service.changeBeta(-1L, List.of()));
        assertBadRequest(() -> service.changeBeta(9007199254740991L, List.of()));
        verifyNoInteractions(store);
    }

    @Test
    void emptySelectionIsExplicitAndCanRevokeEveryMember() {
        var empty =
                new ExperienceFlagStore.Setting(
                        CATALOG, ExperienceAudience.SELECTED, 8L, ACTIVATED, List.of());
        when(store.change(CATALOG, ExperienceAudience.SELECTED, 7L, ACTOR, List.of()))
                .thenReturn(empty);
        when(store.targetIds(CATALOG)).thenReturn(List.of());
        when(store.changeBeta(7L, List.of(), ACTOR))
                .thenReturn(new ExperienceFlagStore.BetaRoster(8L, List.of()));
        var service = service(false);
        assertThat(service.change(CATALOG, ExperienceAudience.SELECTED, 7L, List.of()))
                .isEqualTo(empty);
        assertThat(service.changeBeta(7L, List.of()).targetIds()).isEmpty();
    }

    @Test
    void conflictsAreReturnedAndNotRetriedWithAFresherRevision() {
        when(store.changeBeta(7L, List.of(ACTOR), ACTOR)).thenThrow(ApiException.conflict("Stale"));
        when(store.change(CATALOG, ExperienceAudience.SELECTED, 7L, ACTOR, List.of(ACTOR)))
                .thenThrow(ApiException.conflict("Stale"));
        var service = service(false);
        assertStatus(HttpStatus.CONFLICT, () -> service.changeBeta(7L, List.of(ACTOR)));
        assertStatus(
                HttpStatus.CONFLICT,
                () -> service.change(CATALOG, ExperienceAudience.SELECTED, 7L, List.of(ACTOR)));
        verify(store).changeBeta(7L, List.of(ACTOR), ACTOR);
        verify(store).change(CATALOG, ExperienceAudience.SELECTED, 7L, ACTOR, List.of(ACTOR));
    }

    @Test
    void flagHttpBoundaryRejectsExtraActorClaimsAndInvalidSelectedLists() {
        var controller = new ExperienceFlagController(service(false));
        var json = JsonMapper.builder().build();
        for (String invalid :
                List.of(
                        "{\"audience\":\"SELECTED\",\"revision\":7}",
                        "{\"audience\":\"SELECTED\",\"revision\":7,\"targetIds\":null}",
                        "{\"audience\":\"SELECTED\",\"revision\":7,\"targetIds\":[\"19\"]}",
                        "{\"audience\":\"SELECTED\",\"revision\":7,\"targetIds\":[1.25]}",
                        "{\"audience\":\"SELECTED\",\"revision\":7,\"targetIds\":[19,19]}",
                        "{\"audience\":\"SELECTED\",\"revision\":7,\"targetIds\":{}}",
                        "{\"audience\":\"ALL\",\"revision\":7,\"targetIds\":[19]}",
                        "{\"audience\":\"BETA\",\"revision\":7,\"targetIds\":[19]}",
                        "{\"audience\":\"SELECTED\",\"revision\":7,\"targetIds\":[19],\"actorId\":3}",
                        "{\"audience\":\"BETA\",\"revision\":7,\"roles\":[\"OWNER\"]}")) {
            assertBadRequest(() -> controller.change(CATALOG, json.readTree(invalid)));
        }
        verifyNoInteractions(store);
    }

    @Test
    void selectedEmptyMembershipIsSerializedExplicitlyButLegacyResponseRemainsUnchanged() {
        var json = JsonMapper.builder().build();
        var legacy = json.valueToTree(setting(CATALOG, ExperienceAudience.NEW));
        assertThat(legacy.has("targetIds")).isFalse();
        var explicitEmpty =
                json.valueToTree(
                        new ExperienceFlagStore.Setting(
                                CATALOG, ExperienceAudience.SELECTED, REVISION, ACTIVATED, List.of()));
        assertThat(explicitEmpty.path("targetIds").isArray()).isTrue();
        assertThat(explicitEmpty.path("targetIds").size()).isZero();
    }

    @Test
    void userExposureContainsNoRosterOrSelectedAccountIdentifiers() {
        when(store.read(CATALOG)).thenReturn(setting(CATALOG, ExperienceAudience.BETA));
        when(store.read(VARIANTS)).thenReturn(setting(VARIANTS, ExperienceAudience.SELECTED));
        when(store.betaMember(CATALOG, ACTOR, REVISION)).thenReturn(true);
        when(store.selected(VARIANTS, ACTOR, REVISION)).thenReturn(true);
        var service = service(false);
        var rollout = new CurrentFeatureRollout(account, roles, new FeaturePolicy(false, Map.of()));
        var controller = new FeatureExposureController(account, rollout, null, service);
        var body = controller.features();
        assertThat(body.getHeaders().getCacheControl()).isEqualTo("no-store");
        var json = JsonMapper.builder().build().valueToTree(body.getBody());
        assertThat(json.path("experienceFlags").path(CATALOG).asBoolean()).isTrue();
        assertThat(json.path("experienceFlags").path(VARIANTS).asBoolean()).isTrue();
        assertThat(json.toString()).doesNotContain("targetIds", "betaRoster", "accountId");
        verify(store, never()).readBeta();
        verify(store, never()).targetIds(VARIANTS);
    }

    private ExperienceFlagService service(boolean killed) {
        var boundary = new ExperienceFlagBoundary(environment, new FeaturePolicy(killed, Map.of()));
        return new ExperienceFlagService(account, roles, boundary, store, environment);
    }

    private static ExperienceFlagStore.Setting setting(String key, ExperienceAudience audience) {
        return new ExperienceFlagStore.Setting(key, audience, REVISION, ACTIVATED);
    }

    private static void assertDenied(Runnable call) {
        assertStatus(HttpStatus.FORBIDDEN, call);
    }

    private static void assertBadRequest(Runnable call) {
        assertStatus(HttpStatus.BAD_REQUEST, call);
    }

    private static void assertStatus(HttpStatus status, Runnable call) {
        assertThatThrownBy(call::run)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> assertThat(error.toResponse().getStatusCode()).isEqualTo(status));
    }
}
