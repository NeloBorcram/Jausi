package at.jausi.feature;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/** Feature-owned tables; account reads are limited to IDs and creation timestamps. */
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
                    insert into experience_flag_change (feature_key, revision, audience, actor_account_id, target_ids)
                    values (:key, :revision, :audience, :actor, :targets)
                    """,
            nativeQuery = true)
    int appendChange(
            @Param("key") String key,
            @Param("revision") long revision,
            @Param("audience") String audience,
            @Param("actor") long actor,
            @Param("targets") String targets);

    @Query(
            value = "select extract(epoch from created_at) from account where id = :actor",
            nativeQuery = true)
    Optional<BigDecimal> creationEpoch(@Param("actor") long actor);

    @Query(
            value =
                    "select target_id from experience_selected_target where feature_key = :key order by target_id",
            nativeQuery = true)
    List<Long> targetIds(@Param("key") String key);

    @Modifying
    @Transactional
    @Query(
            value = "delete from experience_selected_target where feature_key = :key",
            nativeQuery = true)
    int clearTargets(@Param("key") String key);

    @Modifying
    @Transactional
    @Query(
            value =
                    """
                    insert into experience_selected_target (feature_key, target_id)
                    select :key, id from account where id = :target
                    """,
            nativeQuery = true)
    int addTarget(@Param("key") String key, @Param("target") long target);

    @Query(
            value =
                    """
                    select exists (
                        select 1 from experience_selected_target t
                        join experience_flag f on f.feature_key = t.feature_key
                        where f.feature_key = :key and f.audience = 'SELECTED'
                          and f.revision = :revision and t.target_id = :actor
                    )
                    """,
            nativeQuery = true)
    boolean selected(
            @Param("key") String key,
            @Param("actor") long actor,
            @Param("revision") long revision);

    @Query(
            value =
                    """
                    select exists (
                        select 1 from experience_beta_member m
                        join experience_flag f on f.feature_key = :key
                        where f.audience = 'BETA' and f.revision = :revision and m.target_id = :actor
                    )
                    """,
            nativeQuery = true)
    boolean betaMember(
            @Param("key") String key,
            @Param("actor") long actor,
            @Param("revision") long revision);

    @Query(
            value = "select revision from experience_beta_roster where singleton = true",
            nativeQuery = true)
    Optional<Long> betaRevision();

    @Query(value = "select target_id from experience_beta_member order by target_id", nativeQuery = true)
    List<Long> betaTargetIds();

    @Modifying
    @Transactional
    @Query(
            value =
                    "update experience_beta_roster set revision = revision + 1 where singleton = true and revision = :revision",
            nativeQuery = true)
    int changeBeta(@Param("revision") long revision);

    @Modifying
    @Transactional
    @Query(value = "delete from experience_beta_member", nativeQuery = true)
    int clearBeta();

    @Modifying
    @Transactional
    @Query(
            value =
                    "insert into experience_beta_member (target_id) select id from account where id = :target",
            nativeQuery = true)
    int addBeta(@Param("target") long target);

    @Modifying
    @Transactional
    @Query(
            value =
                    """
                    insert into experience_beta_change (revision, actor_account_id, target_ids)
                    values (:revision, :actor, :targets)
                    """,
            nativeQuery = true)
    int appendBetaChange(
            @Param("revision") long revision,
            @Param("actor") long actor,
            @Param("targets") String targets);
}
