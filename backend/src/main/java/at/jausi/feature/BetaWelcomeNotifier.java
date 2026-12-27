package at.jausi.feature;

import java.util.Optional;
import java.util.concurrent.Semaphore;
import org.springframework.stereotype.Component;

/** Non-persistent SMTP adapter; never retries or discloses a private identity or SMTP response. */
@Component
class BetaWelcomeNotifier {
    private final VerifiedBetaRecipient recipients;
    private final BetaWelcomeMailSender sender;
    private final Semaphore permit = new Semaphore(1);

    BetaWelcomeNotifier(VerifiedBetaRecipient recipients, BetaWelcomeMailSender sender) {
        this.recipients = recipients;
        this.sender = sender;
    }

    boolean configured() {
        return sender.configured();
    }

    BetaWelcomeAttempts.Outcome send(long target, Runnable beforeSend) {
        if (!configured() || !permit.tryAcquire()) return BetaWelcomeAttempts.Outcome.SKIPPED;
        try {
            Optional<String> verified;
            try {
                verified = recipients.find(target);
            } catch (RuntimeException unavailable) {
                return BetaWelcomeAttempts.Outcome.SKIPPED;
            }
            if (verified == null || verified.isEmpty()) return BetaWelcomeAttempts.Outcome.SKIPPED;
            // Recipient resolution can be slow; check the current actor and membership again.
            beforeSend.run();
            try {
                sender.send(verified.get());
                return BetaWelcomeAttempts.Outcome.ACCEPTED;
            } catch (RuntimeException failedOrUnknown) {
                // A timeout or failure may already have reached the relay; do not retry.
                return BetaWelcomeAttempts.Outcome.UNCONFIRMED;
            }
        } finally {
            permit.release();
        }
    }
}
