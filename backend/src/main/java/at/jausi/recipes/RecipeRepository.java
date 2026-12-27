package at.jausi.recipes;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface RecipeRepository extends JpaRepository<Recipe, Long> {
    /**
     * The archive with all ingredient lines in one query (no N+1), unordered: RecipeService sorts
     * once, with the German collator.
     */
    @EntityGraph(attributePaths = "ingredients")
    List<Recipe> findByAccountId(Long accountId);

    Optional<Recipe> findByIdAndAccountId(Long id, Long accountId);

    Optional<Recipe> findByAccountIdAndStarterKey(Long accountId, String starterKey);

    /**
     * Like {@link #findByIdAndAccountId}, but locks the recipe row until the transaction ends. A
     * concurrent delete or update waits; if the row was deleted first, the result is empty.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Recipe> findForUpdateByIdAndAccountId(Long id, Long accountId);

    boolean existsByAccountIdAndNormalizedName(Long accountId, String normalizedName);

    boolean existsByAccountIdAndNormalizedNameAndIdNot(
            Long accountId, String normalizedName, Long id);

    /**
     * Deletes the recipe of this account (its ingredient lines go by database cascade); returns the
     * row count.
     */
    @Modifying
    @Query(
            value = "delete from recipe where id = :id and account_id = :accountId",
            nativeQuery = true)
    int deleteByIdAndAccountId(@Param("id") Long id, @Param("accountId") Long accountId);
}
