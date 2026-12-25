package at.jausi.account;

import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface RetiredIdentityRepository extends JpaRepository<RetiredIdentityRow, byte[]> {
    boolean existsByDigestAndCompletedAtIsNotNull(byte[] digest);

    @Modifying
    @Query("update RetiredIdentityRow r set r.completedAt=:time where r.digest=:digest")
    int complete(@Param("digest") byte[] digest, @Param("time") Instant time);
}
