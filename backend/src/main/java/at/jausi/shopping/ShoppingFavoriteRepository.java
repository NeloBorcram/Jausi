package at.jausi.shopping;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

interface ShoppingFavoriteRepository extends JpaRepository<ShoppingFavoriteRow, Long> {
    List<ShoppingFavoriteRow> findByAccountIdOrderByIdDesc(long accountId);

    Optional<ShoppingFavoriteRow> findByIdAndAccountId(long id, long accountId);

    boolean existsByAccountIdAndIdentityKey(long accountId, String identityKey);

    long countByAccountId(long accountId);
}
