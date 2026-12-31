package at.jausi.account;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface PersonalAccessTokenRepository extends JpaRepository<PersonalAccessToken, UUID> {
    Optional<PersonalAccessToken> findByTokenHash(String tokenHash);

    Optional<PersonalAccessToken> findByIdAndAccountId(UUID id, long accountId);

    List<PersonalAccessToken>
            findByAccountIdAndRevokedAtIsNullAndExpiresAtAfterOrderByCreatedAtDesc(
                    long accountId, Instant now);

    void deleteByAccountIdAndExpiresAtBefore(long accountId, Instant before);
}
