package at.jausi.account;

import java.util.UUID;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Storage for private admin operations. No API can write administrative intents. Each append
 * commits independently; the caller must authorize and verify target state under proper
 * serialization before external writes. A later unknown, unconfirmed or partially completed
 * operation must remain pending: never append a terminal result merely because an external HTTP
 * response was received.
 */
@Transactional(readOnly = true)
interface AdminActionLedgerRepository extends Repository<AdminActionIntentRow, UUID> {
    /**
     * A successful commit records the intent and reserves the realm's only pending slot. A unique
     * constraint violation means no new operation may be dispatched; do not retry automatically.
     */
    @Modifying
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @Query(
            value =
                    """
                    insert into admin_action_intent
                        (operation_id, actor_account_id, target_account_id, action, target_role, target_binding_digest)
                    values (:operationId, :actorId, :targetId, :action, cast(:targetRole as text), :bindingDigest)
                    """,
            nativeQuery = true)
    int recordIntent(
            @Param("operationId") UUID operationId,
            @Param("actorId") long actorId,
            @Param("targetId") long targetId,
            @Param("action") String action,
            @Param("targetRole") String targetRole,
            @Param("bindingDigest") String bindingDigest);

    /**
     * Only the exact pending operation may be completed. SUCCESS requires confirmed final state and
     * any required session revocation; CONFIRMED_FAILURE requires proved absence of side effects.
     * Unknown state, including ambiguous mail delivery, never writes a terminal event.
     */
    @Modifying
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @Query(
            value =
                    """
                    insert into admin_action_result (operation_id, outcome) values (:operationId, :outcome)
                    """,
            nativeQuery = true)
    int recordVerifiedResult(
            @Param("operationId") UUID operationId, @Param("outcome") String outcome);

    @Query(
            value =
                    """
                    select exists (select 1 from admin_action_pending where operation_id = :operationId)
                    """,
            nativeQuery = true)
    Boolean isPending(@Param("operationId") UUID operationId);

    /** Distinguish an occupied global slot from an intent ID that has already been used. */
    @Query(
            value =
                    """
                    select exists (
                        select 1 from admin_action_intent where operation_id = :operationId)
                    """,
            nativeQuery = true)
    Boolean hasIntent(@Param("operationId") UUID operationId);

    /**
     * Match the exact immutable intent and its currently reserved slot before recording a result.
     */
    @Query(
            value =
                    """
                    select exists (
                        select 1 from admin_action_pending p join admin_action_intent i
                            on i.operation_id = p.operation_id
                        where i.operation_id = :operationId
                            and i.actor_account_id = :actorId
                            and i.target_account_id = :targetId
                            and i.action = :action
                            and i.target_role is not distinct from cast(:targetRole as text)
                            and i.target_binding_digest = :bindingDigest)
                    """,
            nativeQuery = true)
    Boolean matchesPendingIntent(
            @Param("operationId") UUID operationId,
            @Param("actorId") long actorId,
            @Param("targetId") long targetId,
            @Param("action") String action,
            @Param("targetRole") String targetRole,
            @Param("bindingDigest") String bindingDigest);

    /** Future fail-closed access checks must use a live primary-database read, never a cache. */
    @Query(
            value =
                    """
                    select exists (select 1 from admin_action_pending p join admin_action_intent i
                        on i.operation_id = p.operation_id
                        where i.target_account_id = :targetId and i.action in ('SUSPEND', 'REVOKE_ROLE'))
                    """,
            nativeQuery = true)
    Boolean hasPendingRestriction(@Param("targetId") long targetId);

    /** Block both restrictive and enabling changes until the result is verified and committed. */
    @Query(
            value =
                    """
                    select exists (select 1 from admin_action_pending p join admin_action_intent i
                        on i.operation_id = p.operation_id
                        where i.target_account_id = :targetId
                        and i.action in ('SUSPEND', 'RESUME', 'GRANT_ROLE', 'REVOKE_ROLE'))
                    """,
            nativeQuery = true)
    Boolean hasPendingAccessChange(@Param("targetId") long targetId);
}
