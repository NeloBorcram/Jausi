package at.jausi.feature;

import at.jausi.web.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class JdbcExperienceFlagStore implements ExperienceFlagStore {
    private final JdbcTemplate jdbc;

    JdbcExperienceFlagStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Setting read(String key) {
        return jdbc
                .query(
                        "select feature_key, audience, revision, enabled_at from experience_flag where feature_key = ?",
                        (row, index) -> setting(row),
                        key)
                .stream()
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Missing experience flag"));
    }

    @Override
    public Setting change(String key, ExperienceAudience audience, long revision, long actor) {
        // The expected revision is checked by the database while updating the locked row.
        // Re-selecting the same audience preserves its original activation cutoff.
        int updated =
                jdbc.update(
                        """
                        update experience_flag
                           set audience = ?, revision = revision + 1,
                               enabled_at = case when audience = ? then enabled_at
                                                 when ? = 'NONE' then null
                                                 else clock_timestamp() end
                         where feature_key = ? and revision = ?
                        """,
                        audience.name(),
                        audience.name(),
                        audience.name(),
                        key,
                        revision);
        if (updated != 1) throw ApiException.conflict("Experience flag changed; refresh.");
        Setting stored = read(key);
        jdbc.update(
                """
                insert into experience_flag_change (feature_key, revision, audience, actor_account_id)
                values (?, ?, ?, ?)
                """,
                key,
                stored.revision(),
                audience.name(),
                actor);
        return stored;
    }

    @Override
    public Instant createdAt(long actor) {
        var values =
                jdbc.query(
                        "select created_at from account where id = ?",
                        (row, index) -> row.getObject("created_at", OffsetDateTime.class),
                        actor);
        if (values.size() != 1 || values.get(0) == null) return null;
        return values.get(0).toInstant();
    }

    private static Setting setting(ResultSet row) throws SQLException {
        OffsetDateTime enabledAt = row.getObject("enabled_at", OffsetDateTime.class);
        return new Setting(
                row.getString("feature_key"),
                ExperienceAudience.valueOf(row.getString("audience")),
                row.getLong("revision"),
                enabledAt == null ? null : enabledAt.toInstant());
    }
}
