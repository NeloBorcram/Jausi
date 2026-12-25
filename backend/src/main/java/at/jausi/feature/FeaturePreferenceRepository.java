package at.jausi.feature;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/** Narrow persistence for the feature module's own preference table. */
@Transactional(readOnly = true)
interface FeaturePreferenceRepository
        extends Repository<FeaturePreferenceRow, FeaturePreferenceKey> {
    interface Choice {
        String getFeatureKey();

        Boolean getEnabled();
    }

    @Query(
            value =
                    """
                    select feature_key as "featureKey", enabled as "enabled"
                    from account_feature_preferences where account_id = :accountId
                    """,
            nativeQuery = true)
    List<Choice> choices(@Param("accountId") long accountId);

    /** A parent-row lock serializes saving with account deletion; it changes no account data. */
    @Transactional
    @Query(value = "select id from account where id = :accountId for update", nativeQuery = true)
    Optional<Long> lockParent(@Param("accountId") long accountId);

    @Modifying
    @Transactional
    @Query(
            value =
                    """
                    insert into account_feature_preferences (account_id, feature_key, enabled)
                    values (:accountId, :feature, :enabled)
                    on conflict (account_id, feature_key) do update
                    set enabled = excluded.enabled, updated_at = current_timestamp
                    """,
            nativeQuery = true)
    int upsert(
            @Param("accountId") long accountId,
            @Param("feature") String feature,
            @Param("enabled") boolean enabled);
}
