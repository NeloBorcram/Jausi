package at.jausi.account;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface RecipeIntegrationGrantRepository extends JpaRepository<RecipeIntegrationGrant, UUID> {
    Optional<RecipeIntegrationGrant> findByTokenHash(String tokenHash);

    Optional<RecipeIntegrationGrant> findByIdAndAccountId(UUID id, long accountId);

    List<RecipeIntegrationGrant> findByAccountIdAndExpiresAtAfterOrderByExpiresAtDesc(
            long accountId, Instant now);

    void deleteByAccountIdAndExpiresAtLessThanEqual(long accountId, Instant now);
}
