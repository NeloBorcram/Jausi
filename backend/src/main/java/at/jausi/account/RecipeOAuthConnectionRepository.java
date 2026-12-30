package at.jausi.account;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface RecipeOAuthConnectionRepository extends JpaRepository<RecipeOAuthConnection, UUID> {
    /** Scalar projection only, never cache a managed entity before the owning account is locked. */
    interface Candidate {
        UUID getId();

        Long getOwner();
    }

    @Query(
            """
            select c.id as id, c.accountId as owner
            from RecipeOAuthConnection c, RecipeOAuthRefreshToken t
            where t.connectionId = c.id and t.tokenHash = :hash
            """)
    Optional<Candidate> refreshCandidate(@Param("hash") String hash);

    @Query(
            """
            select c.id as id, c.accountId as owner
            from RecipeOAuthConnection c where c.accessHash = :hash
            """)
    Optional<Candidate> accessCandidate(@Param("hash") String hash);

    Optional<RecipeOAuthConnection> findByAccessHash(String hash);

    Optional<RecipeOAuthConnection> findByIdAndAccountId(UUID id, long owner);

    @Query(
            """
            select c from RecipeOAuthConnection c
            where c.accountId = :owner and c.revokedAt is null
              and c.expiresAt > :now and c.idleExpiresAt > :now
            order by c.createdAt desc
            """)
    List<RecipeOAuthConnection> active(@Param("owner") long owner, @Param("now") Instant now);

    /**
     * Called under the account write lock, before loading any family entity in this transaction.
     */
    @Modifying
    @Query(
            """
            delete from RecipeOAuthConnection c where c.accountId = :owner
              and (c.expiresAt <= :now or c.revokedAt is not null or c.idleExpiresAt <= :now)
            """)
    int pruneInactive(@Param("owner") long owner, @Param("now") Instant now);
}
