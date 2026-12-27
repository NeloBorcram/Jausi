package at.jausi.feature;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/** Feature-owned policy and audit storage. No account data is written by this repository. */
@Transactional(readOnly = true)
interface ThemePolicyRepository extends Repository<ThemePolicyRow, Boolean> {
    Optional<ThemePolicyRow> findById(Boolean singleton);

    @Transactional
    @Query(
            value = "select * from theme_policy where singleton = true for update",
            nativeQuery = true)
    Optional<ThemePolicyRow> lock();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query(
            value =
                    """
                    update theme_policy
                    set theme = cast(:theme as text), mode = :mode, revision = revision + 1
                    where singleton = true and revision = :revision
                    """,
            nativeQuery = true)
    int change(
            @Param("theme") String theme,
            @Param("mode") String mode,
            @Param("revision") long revision);

    @Modifying
    @Transactional
    @Query(
            value =
                    """
                    insert into theme_policy_change (theme, mode, revision, actor_account_id)
                    values (cast(:theme as text), :mode, :revision, :actor)
                    """,
            nativeQuery = true)
    int appendChange(
            @Param("theme") String theme,
            @Param("mode") String mode,
            @Param("revision") long revision,
            @Param("actor") long actor);

    @Query("select c from ThemePolicyChangeRow c order by c.revision desc")
    List<ThemePolicyChangeRow> recentChanges(Pageable pageable);
}
