package at.jausi.feature;

/** A single transactional welcome email; a failed/uncertain submission must not be retried. */
interface BetaWelcomeMailSender {
    boolean configured();

    void send(String recipient);
}
