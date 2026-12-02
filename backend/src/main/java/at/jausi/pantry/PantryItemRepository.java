package at.jausi.pantry;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PantryItemRepository extends JpaRepository<PantryItem, PantryItemId> {
    List<PantryItem> findByAccountId(Long accountId);

    boolean existsByAccountIdAndIngredientId(Long accountId, Long ingredientId);
}
