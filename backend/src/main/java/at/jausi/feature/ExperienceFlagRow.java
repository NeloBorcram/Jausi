package at.jausi.feature;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/** Read mapping; revision-checked writes go through the narrow feature repository. */
@Entity
@Immutable
@Table(name = "experience_flag")
class ExperienceFlagRow {
    @Id
    @Column(name = "feature_key")
    private String key;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, columnDefinition = "text")
    private ExperienceAudience audience;

    @Column(nullable = false)
    private long revision;

    @Column(name = "enabled_at")
    private Instant enabledAt;

    protected ExperienceFlagRow() {}

    ExperienceFlagStore.Setting setting() {
        return new ExperienceFlagStore.Setting(key, audience, revision, enabledAt);
    }
}
