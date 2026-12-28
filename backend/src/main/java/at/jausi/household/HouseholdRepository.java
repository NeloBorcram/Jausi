package at.jausi.household;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Household-owned persistence; all mutations hold the household row lock. */
interface HouseholdRepository extends JpaRepository<HouseholdRow, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<HouseholdRow> findForUpdateById(long id);

    @Query(
            value = "select household_id from household_member where account_id = :actor",
            nativeQuery = true)
    Optional<Long> membership(@Param("actor") long actor);

    @Query(
            value =
                    "select exists(select 1 from household_member where household_id = :id and"
                            + " account_id = :actor)",
            nativeQuery = true)
    boolean isMember(@Param("id") long id, @Param("actor") long actor);

    @Query(
            value = "select count(*) from household_member where household_id = :id",
            nativeQuery = true)
    long countMembers(@Param("id") long id);

    interface MemberProjection {
        long getId();

        String getEmail();
    }

    @Query(
            value =
                    """
                    select a.id as "id", a.email as "email" from household_member m
                    join account a on a.id = m.account_id
                    where m.household_id = :id order by a.id
                    """,
            nativeQuery = true)
    List<MemberProjection> members(@Param("id") long id);

    @Modifying
    @Query(
            value = "insert into household_member (household_id, account_id) values (:id, :actor)",
            nativeQuery = true)
    int addMember(@Param("id") long id, @Param("actor") long actor);

    @Modifying
    @Query(
            value = "delete from household_member where household_id = :id and account_id = :actor",
            nativeQuery = true)
    int removeMember(@Param("id") long id, @Param("actor") long actor);

    interface PreviewProjection {
        long getOwnerId();

        String getName();
    }

    @Query(
            value =
                    """
                    select h.owner_account_id as "ownerId", h.name as "name"
                    from household h join household_invitation i on h.id = i.household_id
                    where i.token_hash = :hash and i.expires_at > now()
                    """,
            nativeQuery = true)
    Optional<PreviewProjection> preview(@Param("hash") String hash);

    @Query(
            value =
                    "select household_id from household_invitation where token_hash = :hash and"
                            + " expires_at > now()",
            nativeQuery = true)
    Optional<Long> invitedHousehold(@Param("hash") String hash);

    @Query(
            value =
                    """
                    select exists(select 1 from household_invitation where household_id = :id
                        and token_hash = :hash and expires_at > now())
                    """,
            nativeQuery = true)
    boolean isValidInvitation(@Param("id") long id, @Param("hash") String hash);

    @Query(
            value =
                    """
                    select cast(extract(epoch from expires_at) as bigint)
                    from household_invitation where household_id = :id and expires_at > now()
                    """,
            nativeQuery = true)
    Optional<Long> invitationExpirySecond(@Param("id") long id);

    @Modifying
    @Query(
            value =
                    """
                    insert into household_invitation (household_id, token_hash, expires_at)
                    values (:id, :hash, to_timestamp(:expirySecond))
                    on conflict (household_id) do update set token_hash = excluded.token_hash,
                        expires_at = excluded.expires_at
                    """,
            nativeQuery = true)
    int saveInvitation(
            @Param("id") long id,
            @Param("hash") String hash,
            @Param("expirySecond") long expirySecond);

    @Modifying
    @Query(value = "delete from household_invitation where household_id = :id", nativeQuery = true)
    int revokeInvitation(@Param("id") long id);

    interface PantryProjection {
        long getIngredientId();

        boolean getUsedUp();
    }

    @Query(
            value =
                    """
                    select ingredient_id as "ingredientId", used_up as "usedUp"
                    from household_pantry_item where household_id = :id
                    """,
            nativeQuery = true)
    List<PantryProjection> pantry(@Param("id") long id);

    @Modifying
    @Query(
            value =
                    """
                    insert into household_pantry_item (household_id, ingredient_id, used_up)
                    values (:id, :ingredientId, :usedUp)
                    on conflict (household_id, ingredient_id) do update set used_up = excluded.used_up
                    """,
            nativeQuery = true)
    int upsertPantry(
            @Param("id") long id,
            @Param("ingredientId") long ingredientId,
            @Param("usedUp") boolean usedUp);

    @Modifying
    @Query(
            value =
                    "delete from household_pantry_item where household_id = :id and ingredient_id ="
                            + " :ingredientId",
            nativeQuery = true)
    int deletePantry(@Param("id") long id, @Param("ingredientId") long ingredientId);
}
