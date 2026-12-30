package at.jausi.feature;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "cooking_layout_setting")
class CookingLayoutSetting {
    @Id private Integer id;

    @Column(nullable = false)
    private String layout;

    @Column(nullable = false)
    private long revision;

    @Column(name = "changed_by")
    private Long changedBy;

    @Column(name = "changed_at")
    private Instant changedAt;

    protected CookingLayoutSetting() {}

    String layout() {
        return layout;
    }

    long revision() {
        return revision;
    }

    void change(String value, long actor, Instant instant) {
        layout = value;
        revision++;
        changedBy = actor;
        changedAt = instant;
    }
}
