package at.jausi.account;

import java.util.UUID;

/** Private read-only projection; no identity bindings, credentials or provider data. */
interface PendingAdminOperationRow {
    UUID getOperationId();

    Long getActorId();

    Long getTargetId();

    String getAction();

    String getTargetRole();

    Long getOccurredAtMillis();

    Boolean getResultPresent();
}
