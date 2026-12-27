package at.jausi.feature;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Reservation commits before SMTP; a crash leaves an explicitly uncertain attempt. */
@Repository
class BetaWelcomeAttempts {
    static final Duration COOLDOWN = Duration.ofMinutes(15);

    enum Outcome {
        ATTEMPTING,
        ACCEPTED,
        SKIPPED,
        UNCONFIRMED
    }

    enum Reservation {
        CLAIMED,
        REPLAY,
        NOT_MEMBER,
        COOLDOWN,
        CONFIRMATION_REQUIRED
    }

    record Attempt(Instant attemptedAt, Outcome outcome) {}

    record Status(
            boolean member,
            boolean relayConfigured,
            boolean canSend,
            boolean requiresConfirmation,
            Instant retryAfter,
            Attempt lastAttempt) {}

    private final ExperienceFlagRepository repository;

    BetaWelcomeAttempts(ExperienceFlagRepository repository) {
        this.repository = repository;
    }

    boolean member(long target) {
        return repository.welcomeMember(target);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    Status status(long target, boolean configured) {
        if (!member(target)) return new Status(false, configured, false, false, null, null);
        var latest =
                repository
                        .latestWelcome(target)
                        .map(row ->
                                new Attempt(
                                        instant(row.getAttemptedEpoch()),
                                        Outcome.valueOf(row.getOutcome())))
                        .orElse(null);
        var now = instant(repository.databaseEpoch());
        Instant retry = latest == null ? null : latest.attemptedAt.plus(COOLDOWN);
        if (retry != null && !retry.isAfter(now)) retry = null;
        // Never allow a later skipped attempt to erase the risk of a previous accepted/uncertain
        // one.
        return new Status(
                true,
                configured,
                configured && retry == null,
                repository.potentialDuplicateWelcome(target),
                retry,
                latest);
    }

    @Transactional
    Reservation reserve(long target, UUID request, boolean confirmDuplicate) {
        // The membership update also locks this singleton before replacing the roster.
        repository
                .lockBetaRevision()
                .orElseThrow(() -> new IllegalStateException("Beta roster unavailable"));
        if (!member(target)) return Reservation.NOT_MEMBER;
        if (repository.welcomeRequestExists(target, request)) return Reservation.REPLAY;
        var current = status(target, true);
        if (current.retryAfter != null) return Reservation.COOLDOWN;
        if (current.requiresConfirmation && !confirmDuplicate)
            return Reservation.CONFIRMATION_REQUIRED;
        if (repository.reserveWelcome(target, request) != 1)
            throw new IllegalStateException("Mail reservation unavailable");
        return Reservation.CLAIMED;
    }

    @Transactional
    void complete(long target, UUID request, Outcome outcome) {
        if (outcome == Outcome.ATTEMPTING) throw new IllegalArgumentException("Invalid outcome");
        // Account deletion may remove the reservation concurrently; never recreate it.
        repository.completeWelcome(target, request, outcome.name());
    }

    private static Instant instant(BigDecimal epoch) {
        long seconds = epoch.longValue();
        return Instant.ofEpochSecond(
                seconds, epoch.subtract(BigDecimal.valueOf(seconds)).movePointRight(9).longValue());
    }
}
