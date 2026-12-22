package at.jausi.pantry;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PantryItemRepository extends JpaRepository<PantryItem, PantryItemId> {
    List<PantryItem> findByAccountId(Long accountId);

    /**
     * Idempotent upsert of the item and its state: a concurrent call for the same ingredient
     * neither fails nor stores it twice.
     */
    @Modifying
    @Query(
            value =
                    "insert into pantry_item (account_id, ingredient_id, used_up) "
                            + "values (:accountId, :ingredientId, :usedUp) "
                            + "on conflict (account_id, ingredient_id) do update set used_up = excluded.used_up",
            nativeQuery = true)
    void upsert(
            @Param("accountId") Long accountId,
            @Param("ingredientId") Long ingredientId,
            @Param("usedUp") boolean usedUp);

    /**
     * Idempotent delete: a concurrent delete of the same item neither fails nor deletes anything
     * twice.
     */
    @Modifying
    @Query(
            value =
                    "delete from pantry_item where account_id = :accountId and ingredient_id = :ingredientId",
            nativeQuery = true)
    void deleteItem(@Param("accountId") Long accountId, @Param("ingredientId") Long ingredientId);
}
