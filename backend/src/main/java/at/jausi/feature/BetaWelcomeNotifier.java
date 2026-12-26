package at.jausi.feature;

import at.jausi.feature.ExperienceFlagStore.NotificationSummary;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import org.springframework.stereotype.Component;

/** Best effort after commit; the roster is authoritative regardless of mail availability. */
@Component
class BetaWelcomeNotifier {
    private static final int MAX_RECIPIENTS = 10;
    private static final long BUDGET = Duration.ofSeconds(25).toNanos();
    private final VerifiedBetaRecipient recipients;
    private final BetaWelcomeMailSender sender;
    private final Semaphore permit = new Semaphore(1);

    BetaWelcomeNotifier(VerifiedBetaRecipient recipients, BetaWelcomeMailSender sender) {
        this.recipients = recipients;
        this.sender = sender;
    }

    static BetaWelcomeNotifier disabled() {
        return new BetaWelcomeNotifier(
                id -> Optional.empty(),
                new BetaWelcomeMailSender() {
                    @Override
                    public boolean configured() {
                        return false;
                    }

                    @Override
                    public void send(String recipient) {
                        throw new IllegalStateException("Mail unavailable");
                    }
                });
    }

    NotificationSummary notify(List<Long> newlyAdded) {
        var ids = newlyAdded.stream().distinct().toList();
        if (ids.isEmpty()) return new NotificationSummary(0, 0, 0);
        if (!sender.configured() || !permit.tryAcquire()) {
            return new NotificationSummary(0, 0, ids.size());
        }
        long sent = 0;
        long failed = 0;
        long skipped = 0;
        long start = System.nanoTime();
        int considered = 0;
        try {
            for (long id : ids) {
                if (considered++ >= MAX_RECIPIENTS || System.nanoTime() - start > BUDGET) {
                    skipped++;
                    continue;
                }
                Optional<String> verified;
                try {
                    verified = recipients.find(id);
                } catch (RuntimeException unavailable) {
                    skipped++;
                    continue;
                }
                if (verified == null || verified.isEmpty()) {
                    skipped++;
                    continue;
                }
                try {
                    sender.send(verified.get());
                    sent++;
                } catch (RuntimeException failedOrUnknown) {
                    // Not even a failed request is safe to retry: SMTP may already have accepted
                    // it.
                    failed++;
                }
            }
        } finally {
            permit.release();
        }
        return new NotificationSummary(sent, failed, skipped);
    }
}
