package at.jausi.feature;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/** Read mapping of the append-only appearance history. */
@Entity
@Immutable
@Table(name = "theme_policy_change")
class ThemePolicyChangeRow {
    @Id
    private long revision;

    @Column(columnDefinition = "text")
    private String theme;

    @Column(nullable = false, columnDefinition = "text")
    private String mode;

    @Column(name = "actor_account_id", nullable = false)
    private long actorAccountId;

    @Column(name = "changed_at", nullable = false)
    private Instant changedAt;

    protected ThemePolicyChangeRow() {}

    ThemePolicyService.Change change() {
        return new ThemePolicyService.Change(
                new ThemePolicy(theme, mode, revision), actorAccountId, changedAt);
    }
}
