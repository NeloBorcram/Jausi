package at.jausi.account;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AccountRepository extends JpaRepository<Account, Long> {
    Optional<Account> findByEmail(String email);

    boolean existsByEmail(String email);

    Optional<Account> findByOidcIssuerAndOidcSubject(String oidcIssuer, String oidcSubject);

    /** Minimal linked account metadata, never fetch password hashes or private domain content. */
    @Query(
            """
            select new at.jausi.account.AdminUserDirectoryCandidate(a.id, a.email, a.oidcSubject)
            from Account a
            where a.oidcIssuer = :issuer and a.oidcSubject is not null
              and locate(:query, lower(a.email)) > 0
            order by a.id
            """)
    List<AdminUserDirectoryCandidate> adminCandidates(
            @Param("issuer") String issuer, @Param("query") String query, Pageable page);

    /** Stable owner-only continuation without reading or skipping an unbounded page. */
    @Query(
            """
            select new at.jausi.account.AdminUserDirectoryCandidate(a.id, a.email, a.oidcSubject)
            from Account a
            where a.oidcIssuer = :issuer and a.oidcSubject is not null
              and a.id > :after and locate(:query, lower(a.email)) > 0
            order by a.id
            """)
    List<AdminUserDirectoryCandidate> adminCandidatesAfter(
            @Param("issuer") String issuer,
            @Param("query") String query,
            @Param("after") long after,
            Pageable page);

    /** Current minimal binding of a single linked administrative target to the expected issuer. */
    @Query(
            """
            select new at.jausi.account.AdminUserDirectoryCandidate(a.id, a.email, a.oidcSubject)
            from Account a
            where a.id = :id and a.oidcIssuer = :issuer and a.oidcSubject is not null
            """)
    Optional<AdminUserDirectoryCandidate> adminTarget(
            @Param("id") long id, @Param("issuer") String issuer);

    /**
     * Locks the account row until the transaction ends; empty if the account is already deleted.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Account a where a.id = :id")
    Optional<Account> findByIdForUpdate(@Param("id") Long id);
}
