package at.jausi.recipes;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface RecipeImportReceiptRepository extends JpaRepository<RecipeImportReceipt, Long> {
    Optional<RecipeImportReceipt> findByAccountIdAndRequestId(long accountId, UUID requestId);
}
