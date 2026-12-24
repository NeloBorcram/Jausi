package at.jausi.account;

import at.jausi.account.AdminActionCoordinator.Intent;
import at.jausi.account.AdminActionCoordinator.Ledger;
import at.jausi.account.AdminActionCoordinator.Outcome;
import at.jausi.account.AdminActionPolicy.Action;
import java.sql.SQLException;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;

/**
 * Dormant bridge to the independently committed database ledger. This adapter cannot authorize an
 * operation, verify provider effects, release an ambiguous reservation or replay an intent.
 */
final class AdminActionLedgerAdapter implements Ledger {
    private static final Pattern DIGEST = Pattern.compile("[0-9a-f]{64}");
    private final AdminActionLedgerRepository repository;

    AdminActionLedgerAdapter(AdminActionLedgerRepository repository) {
        this.repository = Objects.requireNonNull(repository);
    }

    @Override
    public boolean reserve(Intent intent) {
        validate(intent);
        try {
            if (repository.recordIntent(
                            intent.operationId(),
                            intent.actorId(),
                            intent.targetId(),
                            intent.action().name(),
                            role(intent),
                            intent.targetBindingDigest())
                    != 1) {
                throw unavailable();
            }
            return true;
        } catch (RuntimeException failed) {
            // The rollback of a unique-constraint violation may be identified, but an existing
            // operation ID must never be treated as available for replay, even after completion.
            if (uniqueViolation(failed)) {
                try {
                    if (Boolean.FALSE.equals(repository.hasIntent(intent.operationId()))) {
                        return false;
                    }
                } catch (RuntimeException readFailed) {
                    throw unavailable();
                }
            }
            throw unavailable();
        }
    }

    @Override
    public boolean recordVerifiedResult(Intent intent, Outcome outcome) {
        validate(intent);
        if (outcome != Outcome.SUCCESS && outcome != Outcome.CONFIRMED_FAILURE) {
            throw unavailable();
        }
        try {
            Boolean matches =
                    repository.matchesPendingIntent(
                            intent.operationId(),
                            intent.actorId(),
                            intent.targetId(),
                            intent.action().name(),
                            role(intent),
                            intent.targetBindingDigest());
            if (matches == null) throw unavailable();
            if (!matches) return false;
            // Intent fields are immutable. If another actor has released the slot since our read,
            // the database rejects a second result rather than releasing an unrelated operation.
            if (repository.recordVerifiedResult(intent.operationId(), outcome.name()) != 1) {
                throw unavailable();
            }
            return true;
        } catch (RuntimeException failed) {
            throw unavailable();
        }
    }

    private static void validate(Intent intent) {
        if (intent == null
                || intent.operationId() == null
                || intent.actorId() <= 0
                || intent.targetId() <= 0
                || intent.actorId() == intent.targetId()
                || intent.targetBindingDigest() == null
                || !DIGEST.matcher(intent.targetBindingDigest()).matches()
                || intent.action() == null) {
            throw unavailable();
        }
        boolean roleAction =
                intent.action() == Action.GRANT_ROLE || intent.action() == Action.REVOKE_ROLE;
        if (roleAction
                ? intent.role() == null || intent.role() == AppRole.USER
                : intent.role() != null) {
            throw unavailable();
        }
    }

    private static String role(Intent intent) {
        return intent.role() == null ? null : intent.role().name();
    }

    private static boolean uniqueViolation(RuntimeException failure) {
        if (!(failure instanceof DataIntegrityViolationException)) return false;
        // PostgreSQL unique violation. Other errors and unknown commit outcomes remain ambiguous.
        Throwable current = failure;
        for (int depth = 0; current != null && depth < 16; depth++, current = current.getCause()) {
            if (current instanceof SQLException sql && "23505".equals(sql.getSQLState())) {
                return true;
            }
        }
        return false;
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Administrative operation ledger unavailable");
    }
}
