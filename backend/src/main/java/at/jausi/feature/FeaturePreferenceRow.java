package at.jausi.feature;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/** Mapping only; writes are restricted to the repository's validated opt-out upsert. */
@Entity
@Immutable
@Table(name = "account_feature_preferences")
class FeaturePreferenceRow {
    @EmbeddedId private FeaturePreferenceKey id;

    @Column(nullable = false)
    private boolean enabled;

    @Column(name = "updated_at", nullable = false, insertable = false, updatable = false)
    private Instant updatedAt;

    protected FeaturePreferenceRow() {}
}
