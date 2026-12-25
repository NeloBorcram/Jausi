package at.jausi.account;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Each method commits before returning; provider calls never run inside the business transaction.
 */
@Repository
class LinkedDeletionStore implements LinkedAccountDeletion.Store {
    private final AccountRepository accounts;
    private final LinkedDeletionRequestRepository requests;
    private final RetiredIdentityRepository retired;
    private final LinkedDeletionEventRepository events;
    private final TransactionTemplate transactions;

    LinkedDeletionStore(
            AccountRepository accounts,
            LinkedDeletionRequestRepository requests,
            RetiredIdentityRepository retired,
            LinkedDeletionEventRepository events,
            PlatformTransactionManager manager) {
        this.accounts = accounts;
        this.requests = requests;
        this.retired = retired;
        this.events = events;
        transactions = new TransactionTemplate(manager);
        transactions.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Override
    public Optional<LinkedAccountDeletion.Target> begin(long id, String issuer, String subject) {
        return transactions.execute(status -> {
            var account =
                    accounts.findByIdForUpdate(id).filter(a -> a.matchesIdentity(issuer, subject));
            if (account.isEmpty()) return Optional.empty();
            var existing = requests.findById(id);
            if (existing.isPresent()
                    && (!existing.get().issuer.equals(issuer)
                            || !existing.get().subject.equals(subject)))
                throw new IllegalStateException("Deletion binding changed");
            if (existing.isEmpty()) {
                var intent =
                        requests.saveAndFlush(new LinkedDeletionRequestRow(id, issuer, subject));
                retired.saveAndFlush(new RetiredIdentityRow(digest(issuer, subject)));
                events.save(new LinkedDeletionEventRow(intent.operationId, id, "REQUESTED"));
            }
            return Optional.of(new LinkedAccountDeletion.Target(id, issuer, subject));
        });
    }

    @Override
    public void complete(LinkedAccountDeletion.Target target) {
        transactions.executeWithoutResult(status -> {
            var account = accounts.findByIdForUpdate(target.accountId());
            if (account.isEmpty()) {
                if (retired.existsByDigestAndCompletedAtIsNotNull(
                        digest(target.issuer(), target.subject()))) return;
                throw new IllegalStateException("Deletion completion unavailable");
            }
            if (!account.get().matchesIdentity(target.issuer(), target.subject()))
                throw new IllegalStateException("Deletion binding changed");
            var intent = requests.findById(target.accountId()).orElseThrow();
            if (!intent.issuer.equals(target.issuer()) || !intent.subject.equals(target.subject()))
                throw new IllegalStateException("Deletion intent changed");
            events.save(
                    new LinkedDeletionEventRow(intent.operationId, target.accountId(), "COMPLETE"));
            accounts.delete(account.get());
            accounts.flush();
            if (retired.complete(digest(target.issuer(), target.subject()), Instant.now()) != 1)
                throw new IllegalStateException("Deletion guard missing");
        });
    }

    boolean isPending(long id) {
        return requests.existsById(id);
    }

    boolean isRetired(String issuer, String subject) {
        return retired.existsById(digest(issuer, subject));
    }

    List<Pending> pending() {
        return requests.findTop1ByOrderByRequestedAtAsc().stream()
                .map(r ->
                        new Pending(
                                r.operationId,
                                new LinkedAccountDeletion.Target(r.accountId, r.issuer, r.subject),
                                r.requestedAt))
                .toList();
    }

    void recordRetry(UUID operation, long actor) {
        var pending = requests.findByOperationId(operation).orElseThrow();
        events.save(new LinkedDeletionEventRow(pending.operationId, actor, "RETRY"));
    }

    private static byte[] digest(String issuer, String subject) {
        try {
            return MessageDigest.getInstance("SHA-256")
                    .digest((issuer + "\n" + subject).getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    record Pending(UUID operation, LinkedAccountDeletion.Target target, Instant requestedAt) {
        @Override
        public String toString() {
            return "PendingDeletion[redacted]";
        }
    }
}
