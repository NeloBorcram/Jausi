package at.jausi.shopping;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface ShoppingItemRepository extends JpaRepository<ShoppingItemRow, Long> {
    List<ShoppingItemRow> findByListIdOrderById(long listId);
}
