package at.jausi.feature;

import java.math.BigDecimal;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/** Feature-owned tables; only the authoritative account creation timestamp may be read. */
@Transactional(readOnly = true)
interface ExperienceFlagRepository extends Repository<ExperienceFlagRow, String> {
    Optional<ExperienceFlagRow> findById(String key);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query(
            value =
                    """
                    update experience_flag
                       set audience = :audience, revision = revision + 1,
                           enabled_at = case when audience = :audience then enabled_at
                                             when :audience = 'NONE' then null
                                             else clock_timestamp() end
                     where feature_key = :key and revision = :revision
                    """,
            nativeQuery = true)
    int change(
            @Param("key") String key,
            @Param("audience") String audience,
            @Param("revision") long revision);

    @Modifying
    @Transactional
    @Query(
            value =
                    """
                    insert into experience_flag_change (feature_key, revision, audience, actor_account_id)
                    values (:key, :revision, :audience, :actor)
                    """,
            nativeQuery = true)
    int appendChange(
            @Param("key") String key,
            @Param("revision") long revision,
            @Param("audience") String audience,
            @Param("actor") long actor);

    @Query(
            value = "select extract(epoch from created_at) from account where id = :actor",
            nativeQuery = true)
    Optional<BigDecimal> creationEpoch(@Param("actor") long actor);
}
