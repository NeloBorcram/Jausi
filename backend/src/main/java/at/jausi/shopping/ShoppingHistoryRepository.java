package at.jausi.shopping;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

interface ShoppingHistoryRepository extends JpaRepository<ShoppingHistoryRow, Long> {
    Optional<ShoppingHistoryRow> findByAccountIdAndIdentityKey(long accountId, String identityKey);

    long countByAccountId(long accountId);

    List<ShoppingHistoryRow> findByAccountIdOrderByLastUsedDescUsesDescIdAsc(long accountId);

    List<ShoppingHistoryRow> findByAccountIdOrderByUsesDescLastUsedDescIdAsc(long accountId);

    void deleteByAccountId(long accountId);
}
