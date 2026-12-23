package at.jausi.audit;

import java.time.Instant;

public record AuditEvent(
        long id,
        long actorAccountId,
        Long targetAccountId,
        AuditAction action,
        Instant occurredAt,
        AuditOutcome outcome) {}
