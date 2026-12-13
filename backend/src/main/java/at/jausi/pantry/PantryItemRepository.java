package at.jausi.pantry;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PantryItemRepository extends JpaRepository<PantryItem, PantryItemId> {
    List<PantryItem> findByAccountId(Long accountId);

    /**
     * Idempotent insert: a concurrent add of the same ingredient neither fails nor stores it twice.
     */
    @Modifying
    @Query(
            value =
                    "insert into pantry_item (account_id, ingredient_id) values (:accountId, :ingredientId) "
                            + "on conflict do nothing",
            nativeQuery = true)
    void insertIfAbsent(
            @Param("accountId") Long accountId, @Param("ingredientId") Long ingredientId);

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
