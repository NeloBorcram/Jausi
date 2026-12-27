package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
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
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.SimpleTransactionStatus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The real membership service behind a transaction proxy; no external mail or database. */
class BetaWelcomeNotificationTest {
    private static final long ACTOR = 41L;
    private static final long OLD = 19L;
    private static final long NEW = 83L;
    private static final long UNVERIFIED = 89L;
    private static final String VERIFIED_ADDRESS = "beta@example.test";

    private final MockEnvironment environment = new MockEnvironment();
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);
    private final ExperienceFlagStore store = mock(ExperienceFlagStore.class);
    private final VerifiedBetaRecipient recipients = mock(VerifiedBetaRecipient.class);
    private final BetaWelcomeMailSender sender = mock(BetaWelcomeMailSender.class);
    private final BetaWelcomeAttempts attempts = mock(BetaWelcomeAttempts.class);
    private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
    private final SimpleTransactionStatus status = new SimpleTransactionStatus();
    private final JsonMapper json = JsonMapper.builder().build();
    private ExperienceFlagController controller;

    @BeforeEach
    void configure() {
        environment.setProperty("jausi.experience.full", "true");
        when(account.id()).thenReturn(ACTOR);
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER));
        when(sender.configured()).thenReturn(true);
        when(recipients.find(NEW)).thenReturn(Optional.of(VERIFIED_ADDRESS));
        when(recipients.find(UNVERIFIED)).thenReturn(Optional.empty());
        when(transactions.getTransaction(any())).thenReturn(status);

        var boundary = new ExperienceFlagBoundary(environment, new FeaturePolicy(false, Map.of()));
        var service = new ExperienceFlagService(account, roles, boundary, store, environment);
        var advice = new TransactionInterceptor();
        advice.setTransactionManager(transactions);
        advice.setTransactionAttributeSource(new AnnotationTransactionAttributeSource(false));
        advice.afterPropertiesSet();
        var factory = new ProxyFactory(service);
        factory.setProxyTargetClass(true);
        factory.addAdvice(advice);
        when(attempts.reserve(
                        org.mockito.ArgumentMatchers.anyLong(),
                        any(),
                        org.mockito.ArgumentMatchers.eq(false)))
                .thenReturn(BetaWelcomeAttempts.Reservation.CLAIMED);
        when(attempts.member(org.mockito.ArgumentMatchers.anyLong())).thenReturn(true);
        var proxy = (ExperienceFlagService) factory.getProxy();
        controller =
                new ExperienceFlagController(
                        proxy,
                        new BetaWelcomeDelivery(
                                proxy, attempts, new BetaWelcomeNotifier(recipients, sender)));
    }

    @Test
    void legacyAndExplicitFalseGrantMembershipWithoutSendingOrLookingUpRecipient() {
        rosterChange(7, List.of(OLD), List.of(OLD, NEW));
        var legacy = change("{\"revision\":7,\"targetIds\":[19,83]}");
        assertRoster(legacy, 8, List.of(OLD, NEW));
        assertThat(legacy.has("notification")).isFalse();

        rosterChange(8, List.of(OLD, NEW), List.of(OLD, NEW, UNVERIFIED));
        var optedOut =
                change("{\"revision\":8,\"targetIds\":[19,83,89],\"sendNotification\":false}");
        assertRoster(optedOut, 9, List.of(OLD, NEW, UNVERIFIED));
        assertThat(optedOut.has("notification")).isFalse();

        verifyNoInteractions(recipients, sender);
    }

    @Test
    void explicitOptInSendsOnlyToNewVerifiedMemberAndOnlyAfterCommit() {
        rosterChange(7, List.of(OLD), List.of(OLD, NEW, UNVERIFIED));
        var result = change("{\"revision\":7,\"targetIds\":[89,83,19],\"sendNotification\":true}");

        assertRoster(result, 8, List.of(OLD, NEW, UNVERIFIED));
        assertCounts(result, 1, 0, 1);
        var ordered = inOrder(store, transactions, sender);
        ordered.verify(store).changeBeta(7, List.of(OLD, NEW, UNVERIFIED), ACTOR);
        ordered.verify(transactions).commit(status);
        ordered.verify(sender).send(VERIFIED_ADDRESS);
        verify(recipients, never()).find(OLD);
        verify(recipients).find(NEW);
        verify(recipients).find(UNVERIFIED);
    }

    @Test
    void replayAndRemovalWithOptInNeverEmailExistingOrRemovedMember() {
        rosterChange(7, List.of(OLD), List.of(OLD, NEW));
        assertCounts(
                change("{\"revision\":7,\"targetIds\":[19,83],\"sendNotification\":true}"),
                1,
                0,
                0);
        rosterChange(8, List.of(OLD, NEW), List.of(OLD, NEW));
        assertCounts(
                change("{\"revision\":8,\"targetIds\":[19,83],\"sendNotification\":true}"),
                0,
                0,
                0);
        rosterChange(9, List.of(OLD, NEW), List.of(OLD));
        var removed = change("{\"revision\":9,\"targetIds\":[19],\"sendNotification\":true}");
        assertRoster(removed, 10, List.of(OLD));
        assertCounts(removed, 0, 0, 0);
        verify(sender).send(VERIFIED_ADDRESS);
        verify(recipients).find(NEW);
        verify(recipients, never()).find(OLD);
    }

    @Test
    void malformedOptInAndInjectedRecipientAreRejectedBeforeAnyWrite() {
        for (String invalid :
                List.of(
                        "{\"revision\":7,\"targetIds\":[83],\"sendNotification\":\"true\"}",
                        "{\"revision\":7,\"targetIds\":[83],\"sendNotification\":1}",
                        "{\"revision\":7,\"targetIds\":[83],\"sendNotification\":null}",
                        "{\"revision\":7,\"targetIds\":[83],\"sendNotification\":true,\"email\":\"bad@example.test\"}",
                        "{\"revision\":7,\"targetIds\":[83,83],\"sendNotification\":true}")) {
            assertBadStatus(HttpStatus.BAD_REQUEST, () -> change(invalid));
        }
        verifyNoInteractions(store, recipients, sender);
    }

    @Test
    void ordinaryUserCannotSendInvitationsOrChangeMembership() {
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertBadStatus(
                HttpStatus.FORBIDDEN,
                () -> change("{\"revision\":7,\"targetIds\":[83],\"sendNotification\":true}"));
        verifyNoInteractions(store, recipients, sender);
    }

    @Test
    void failedOrConflictingMembershipWriteNeverSendsAnyEmail() {
        when(store.readBeta()).thenReturn(new ExperienceFlagStore.BetaRoster(7, List.of(OLD)));
        when(store.changeBeta(7, List.of(OLD, NEW), ACTOR))
                .thenThrow(ApiException.conflict("Roster changed"));
        assertBadStatus(
                HttpStatus.CONFLICT,
                () -> change("{\"revision\":7,\"targetIds\":[19,83],\"sendNotification\":true}"));
        verifyNoInteractions(recipients, sender);
        verify(transactions).rollback(status);
    }

    @Test
    void databaseCommitFailureNeverSendsAnyEmailEvenWithSuccessfulStoreResponse() {
        rosterChange(7, List.of(OLD), List.of(OLD, NEW));
        doThrow(new TransactionSystemException("Commit failed")).when(transactions).commit(status);
        assertThatThrownBy(() ->
                        change("{\"revision\":7,\"targetIds\":[19,83],\"sendNotification\":true}"))
                .isInstanceOf(TransactionSystemException.class);
        verifyNoInteractions(recipients, sender);
    }

    @Test
    void roleLostDuringWriteRollsBackAndDoesNotSend() {
        rosterChange(7, List.of(OLD), List.of(OLD, NEW));
        when(roles.roles()).thenReturn(Set.of(AppRole.USER, AppRole.OWNER), Set.of(AppRole.USER));
        assertBadStatus(
                HttpStatus.FORBIDDEN,
                () -> change("{\"revision\":7,\"targetIds\":[19,83],\"sendNotification\":true}"));
        verifyNoInteractions(recipients, sender);
        verify(transactions).rollback(status);
    }

    @Test
    void unavailableMailConfigurationSkipsButMembershipUpdateStaysSuccessful() {
        when(sender.configured()).thenReturn(false);
        rosterChange(7, List.of(OLD), List.of(OLD, NEW));
        var result = change("{\"revision\":7,\"targetIds\":[19,83],\"sendNotification\":true}");

        assertRoster(result, 8, List.of(OLD, NEW));
        assertCounts(result, 0, 0, 1);
        verify(sender, never()).send(VERIFIED_ADDRESS);
        verify(transactions).commit(status);
    }

    @Test
    void mailFailureReturnsCommittedMembershipAndTruthfulCountsWithoutRawError() {
        rosterChange(7, List.of(OLD), List.of(OLD, NEW));
        doThrow(new IllegalStateException("private SMTP response"))
                .when(sender)
                .send(VERIFIED_ADDRESS);
        var result = change("{\"revision\":7,\"targetIds\":[19,83],\"sendNotification\":true}");

        assertRoster(result, 8, List.of(OLD, NEW));
        assertCounts(result, 0, 1, 0);
        assertThat(result.toString()).doesNotContain(VERIFIED_ADDRESS, "private SMTP response");
        verify(transactions).commit(status);
        verify(transactions, never()).rollback(status);
        verify(sender).send(VERIFIED_ADDRESS);
    }

    @Test
    void manualSubmissionHasDurableAcceptedStatusWithoutMembershipChangesOrRecipientDisclosure() {
        var request = UUID.randomUUID();
        var persisted =
                new BetaWelcomeAttempts.Status(
                        true,
                        true,
                        false,
                        true,
                        Instant.parse("2026-12-27T09:15:00Z"),
                        new BetaWelcomeAttempts.Attempt(
                                Instant.parse("2026-12-27T09:00:00Z"),
                                BetaWelcomeAttempts.Outcome.ACCEPTED));
        when(attempts.status(NEW, true)).thenReturn(persisted);
        var response = controller.sendWelcome(NEW, mailRequest(request, false));
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(response.getBody()).isEqualTo(persisted);
        assertThat(controller.readWelcome(NEW).getBody()).isEqualTo(persisted);
        var ordered = inOrder(attempts, sender);
        ordered.verify(attempts).reserve(NEW, request, false);
        ordered.verify(sender).send(VERIFIED_ADDRESS);
        ordered.verify(attempts).complete(NEW, request, BetaWelcomeAttempts.Outcome.ACCEPTED);
        assertThat(response.toString()).doesNotContain(VERIFIED_ADDRESS);
        verifyNoInteractions(store);
    }

    @Test
    void ambiguousSmtpTimeoutIsRecordedAndRepeatingRequestIdNeverSendsAgain() {
        var request = UUID.randomUUID();
        when(attempts.reserve(NEW, request, true))
                .thenReturn(
                        BetaWelcomeAttempts.Reservation.CLAIMED,
                        BetaWelcomeAttempts.Reservation.REPLAY);
        doThrow(new IllegalStateException("private SMTP timeout"))
                .when(sender)
                .send(VERIFIED_ADDRESS);
        var persisted =
                new BetaWelcomeAttempts.Status(
                        true,
                        true,
                        false,
                        true,
                        Instant.now(),
                        new BetaWelcomeAttempts.Attempt(
                                Instant.now(), BetaWelcomeAttempts.Outcome.UNCONFIRMED));
        when(attempts.status(NEW, true)).thenReturn(persisted);
        assertThat(controller.sendWelcome(NEW, mailRequest(request, true)).getBody())
                .isEqualTo(persisted);
        assertThat(controller.sendWelcome(NEW, mailRequest(request, true)).getBody())
                .isEqualTo(persisted);
        verify(sender).send(VERIFIED_ADDRESS);
        verify(attempts).complete(NEW, request, BetaWelcomeAttempts.Outcome.UNCONFIRMED);
        verifyNoInteractions(store);
    }

    @Test
    void manualSendRejectsCooldownConfirmationAndNonMemberWithoutMail() {
        var request = UUID.randomUUID();
        for (var rejected :
                List.of(
                        BetaWelcomeAttempts.Reservation.COOLDOWN,
                        BetaWelcomeAttempts.Reservation.CONFIRMATION_REQUIRED,
                        BetaWelcomeAttempts.Reservation.NOT_MEMBER)) {
            when(attempts.reserve(NEW, request, false)).thenReturn(rejected);
            assertBadStatus(
                    rejected == BetaWelcomeAttempts.Reservation.NOT_MEMBER
                            ? HttpStatus.FORBIDDEN
                            : HttpStatus.CONFLICT,
                    () -> controller.sendWelcome(NEW, mailRequest(request, false)));
        }
        verifyNoInteractions(recipients, sender, store);
    }

    @Test
    void roleLostDuringVerifiedRecipientLookupStopsBeforeSmtpAndRecordsSkipped() {
        var request = UUID.randomUUID();
        when(recipients.find(NEW))
                .thenAnswer(call -> {
                    when(roles.roles()).thenReturn(Set.of(AppRole.USER));
                    return Optional.of(VERIFIED_ADDRESS);
                });
        assertBadStatus(
                HttpStatus.FORBIDDEN,
                () -> controller.sendWelcome(NEW, mailRequest(request, false)));
        verify(sender, never()).send(VERIFIED_ADDRESS);
        verify(attempts).complete(NEW, request, BetaWelcomeAttempts.Outcome.SKIPPED);
        assertBadStatus(HttpStatus.FORBIDDEN, () -> controller.readWelcome(NEW));
    }

    @Test
    void malformedManualRequestAndUnprivilegedReadNeverTouchAttemptStorage() {
        for (String invalid :
                List.of(
                        "{}",
                        "{\"requestId\":\"1-1-1-1-1\",\"confirmDuplicate\":false}",
                        "{\"requestId\":\""
                                + UUID.randomUUID()
                                + "\",\"confirmDuplicate\":false,\"email\":\"bad@example.test\"}")) {
            assertBadStatus(
                    HttpStatus.BAD_REQUEST,
                    () -> controller.sendWelcome(NEW, json.readTree(invalid)));
        }
        when(roles.roles()).thenReturn(Set.of(AppRole.USER));
        assertBadStatus(HttpStatus.FORBIDDEN, () -> controller.readWelcome(NEW));
        assertBadStatus(
                HttpStatus.FORBIDDEN,
                () -> controller.sendWelcome(NEW, mailRequest(UUID.randomUUID(), true)));
        verifyNoInteractions(recipients, sender, attempts, store);
    }

    private JsonNode mailRequest(UUID id, boolean confirm) {
        return json.valueToTree(Map.of("requestId", id.toString(), "confirmDuplicate", confirm));
    }

    private void rosterChange(long revision, List<Long> before, List<Long> after) {
        when(store.readBeta()).thenReturn(new ExperienceFlagStore.BetaRoster(revision, before));
        when(store.changeBeta(revision, after, ACTOR))
                .thenReturn(new ExperienceFlagStore.BetaRoster(revision + 1, after));
    }

    private JsonNode change(String request) {
        var response = controller.changeBeta(json.readTree(request));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        return json.valueToTree(response.getBody());
    }

    private static void assertRoster(JsonNode result, long revision, List<Long> ids) {
        assertThat(result.path("revision").asLong()).isEqualTo(revision);
        assertThat(result.path("targetIds").size()).isEqualTo(ids.size());
        for (int i = 0; i < ids.size(); i++) {
            assertThat(result.path("targetIds").get(i).asLong()).isEqualTo(ids.get(i));
        }
    }

    private static void assertCounts(JsonNode result, int sent, int failed, int skipped) {
        var notification = result.path("notification");
        assertThat(notification.path("sent").isIntegralNumber()).isTrue();
        assertThat(notification.path("failed").isIntegralNumber()).isTrue();
        assertThat(notification.path("skipped").isIntegralNumber()).isTrue();
        assertThat(notification.path("sent").asInt()).isEqualTo(sent);
        assertThat(notification.path("failed").asInt()).isEqualTo(failed);
        assertThat(notification.path("skipped").asInt()).isEqualTo(skipped);
    }

    private static void assertBadStatus(HttpStatus status, Runnable call) {
        assertThatThrownBy(call::run)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> assertThat(error.toResponse().getStatusCode()).isEqualTo(status));
    }
}
