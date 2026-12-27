package at.jausi.feature;

import at.jausi.feature.BetaWelcomeAttempts.Outcome;
import at.jausi.feature.BetaWelcomeAttempts.Reservation;
import at.jausi.feature.ExperienceFlagStore.NotificationSummary;
import at.jausi.web.ApiException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;

/** Coordinates committed reservations and a non-transactional SMTP side effect. */
@Service
class BetaWelcomeDelivery {
    private static final int MAX_RECIPIENTS = 10;
    private static final long BUDGET = Duration.ofSeconds(25).toNanos();
    private final ExperienceFlagService authorization;
    private final BetaWelcomeAttempts attempts;
    private final BetaWelcomeNotifier notifier;

    BetaWelcomeDelivery(
            ExperienceFlagService authorization,
            BetaWelcomeAttempts attempts,
            BetaWelcomeNotifier notifier) {
        this.authorization = authorization;
        this.attempts = attempts;
        this.notifier = notifier;
    }

    BetaWelcomeAttempts.Status status(long target) {
        long actor = authorization.authorizeBetaMail(target);
        var status = attempts.status(target, notifier.configured());
        authorization.checkBetaMail(actor);
        return status;
    }

    BetaWelcomeAttempts.Status send(long target, UUID request, boolean confirmDuplicate) {
        long actor = authorization.authorizeBetaMail(target);
        var reservation = attempts.reserve(target, request, confirmDuplicate);
        switch (reservation) {
            case REPLAY -> {
                /* Same request ID is never sent twice. */
            }
            case NOT_MEMBER -> throw unavailable();
            case COOLDOWN -> throw ApiException.conflict("Mail cooldown; refresh status.");
            case CONFIRMATION_REQUIRED ->
                    throw ApiException.conflict("Duplicate mail confirmation required.");
            case CLAIMED -> execute(actor, target, request, true);
        }
        authorization.checkBetaMail(actor);
        return status(target);
    }

    NotificationSummary notifyAdded(long actor, List<Long> newlyAdded) {
        long accepted = 0, failed = 0, skipped = 0;
        long start = System.nanoTime();
        int considered = 0;
        for (long target : newlyAdded.stream().distinct().toList()) {
            authorization.checkBetaMail(actor);
            UUID request = UUID.randomUUID();
            boolean withinBudget =
                    considered++ < MAX_RECIPIENTS && System.nanoTime() - start <= BUDGET;
            Outcome outcome;
            try {
                var reservation = attempts.reserve(target, request, false);
                outcome =
                        reservation == Reservation.CLAIMED
                                ? execute(actor, target, request, withinBudget)
                                : Outcome.SKIPPED;
            } catch (DataAccessException | TransactionException persistenceUnavailable) {
                // Membership already committed. No automatic resend, even when persistence
                // is interrupted after SMTP, and no diagnostic/identity leaves this layer.
                outcome = Outcome.UNCONFIRMED;
            }
            switch (outcome) {
                case ACCEPTED -> accepted++;
                case SKIPPED -> skipped++;
                case ATTEMPTING, UNCONFIRMED -> failed++;
            }
        }
        authorization.checkBetaMail(actor);
        return new NotificationSummary(accepted, failed, skipped);
    }

    private Outcome execute(long actor, long target, UUID request, boolean allowedWithinBudget) {
        Outcome outcome = Outcome.SKIPPED;
        try {
            authorization.checkBetaMail(actor);
            if (allowedWithinBudget && attempts.member(target)) {
                outcome =
                        notifier.send(
                                target,
                                () -> {
                                    authorization.checkBetaMail(actor);
                                    if (!attempts.member(target)) throw unavailable();
                                });
            }
            return outcome;
        } finally {
            // Reserve before any SMTP and record only the neutral result. If this write fails,
            // ATTEMPTING persists and is treated as uncertain, never as safe to resend.
            attempts.complete(target, request, outcome);
        }
    }

    private static ApiException unavailable() {
        return new ApiException(
                HttpStatus.FORBIDDEN, "FORBIDDEN", "Beta mail unavailable.", List.of());
    }
}
