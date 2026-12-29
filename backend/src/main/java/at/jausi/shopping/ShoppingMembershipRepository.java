package at.jausi.shopping;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** Shopping persistence boundary; all mutation callers hold a transaction and parent row lock. */
interface ShoppingMembershipRepository extends Repository<ShoppingListRow, Long> {
    @Query(
            value =
                    "select exists(select 1 from shopping_list_member where list_id = :listId and account_id = :accountId)",
            nativeQuery = true)
    boolean isMember(@Param("listId") long listId, @Param("accountId") long accountId);

    @Query(
            value = "select count(*) from shopping_list_member where account_id = :accountId",
            nativeQuery = true)
    long countMemberships(@Param("accountId") long accountId);

    interface MemberProjection {
        long getId();

        String getEmail();
    }

    @Query(
            value =
                    """
                    select m.id as "id", a.email as "email"
                    from shopping_list_member m join account a on a.id = m.account_id
                    where m.list_id = :listId order by m.id
                    """,
            nativeQuery = true)
    List<MemberProjection> members(@Param("listId") long listId);

    @Query(
            value = "select list_id from shopping_list_invitation where token_hash = :hash",
            nativeQuery = true)
    Optional<Long> invitedList(@Param("hash") String hash);

    interface InvitationProjection {
        String getHash();

        long getExpirySecond();

        String getInviterName();
    }

    @Query(
            value =
                    """
                    select token_hash as "hash", inviter_name as "inviterName",
                           cast(extract(epoch from expires_at) as bigint) as "expirySecond"
                    from shopping_list_invitation where list_id = :listId
                    """,
            nativeQuery = true)
    Optional<InvitationProjection> invitation(@Param("listId") long listId);

    @Modifying
    @Query(
            value =
                    """
                    insert into shopping_list_invitation(list_id, token_hash, expires_at, inviter_name)
                    values (:listId, :hash, to_timestamp(:expirySecond), :inviterName)
                    on conflict (list_id) do update set token_hash = excluded.token_hash,
                        expires_at = excluded.expires_at, inviter_name = excluded.inviter_name
                    """,
            nativeQuery = true)
    int saveInvite(
            @Param("listId") long listId,
            @Param("hash") String hash,
            @Param("expirySecond") long expirySecond,
            @Param("inviterName") String inviterName);

    @Modifying
    @Query(
            value = "delete from shopping_list_invitation where list_id = :listId",
            nativeQuery = true)
    int revokeInvite(@Param("listId") long listId);

    @Modifying
    @Query(
            value =
                    "insert into shopping_list_member(list_id, account_id) values (:listId, :accountId)",
            nativeQuery = true)
    int addMember(@Param("listId") long listId, @Param("accountId") long accountId);

    @Modifying
    @Query(
            value =
                    "delete from shopping_list_member where list_id = :listId and id = :membershipId",
            nativeQuery = true)
    int removeMember(@Param("listId") long listId, @Param("membershipId") long membershipId);

    @Modifying
    @Query(
            value =
                    "delete from shopping_list_member where list_id = :listId and account_id = :accountId",
            nativeQuery = true)
    int leave(@Param("listId") long listId, @Param("accountId") long accountId);
}
