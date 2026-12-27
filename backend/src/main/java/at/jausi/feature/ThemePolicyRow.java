package at.jausi.feature;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

/** Read mapping; all writes use the revision-checked module repository. */
@Entity
@Immutable
@Table(name = "theme_policy")
class ThemePolicyRow {
    @Id
    private boolean singleton;

    @Column(columnDefinition = "text")
    private String theme;

    @Column(nullable = false, columnDefinition = "text")
    private String mode;

    @Column(nullable = false)
    private long revision;

    protected ThemePolicyRow() {}

    ThemePolicy policy() {
        return new ThemePolicy(theme, mode, revision);
    }
}
