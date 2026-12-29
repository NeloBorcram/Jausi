package at.jausi.shopping;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "shopping_history")
class ShoppingHistoryRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false, updatable = false)
    private long accountId;

    @Column(name = "identity_key", nullable = false, updatable = false)
    private String identityKey;

    @Column(name = "ingredient_id", updatable = false)
    private Long ingredientId;

    @Column(name = "custom_name")
    private String customName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, columnDefinition = "text")
    private ShoppingCategory category;

    @Column(nullable = false)
    private int uses;

    @Column(name = "last_used", nullable = false)
    private Instant lastUsed;

    protected ShoppingHistoryRow() {}

    ShoppingHistoryRow(long actor, String key, Long ingredientId) {
        this.accountId = actor;
        this.identityKey = key;
        this.ingredientId = ingredientId;
    }

    void record(String name, ShoppingCategory category) {
        this.customName = name;
        this.category = category;
        if (uses < Integer.MAX_VALUE) uses++;
        this.lastUsed = Instant.now();
    }

    Long ingredientId() {
        return ingredientId;
    }

    String customName() {
        return customName;
    }

    ShoppingCategory category() {
        return category;
    }

    int uses() {
        return uses;
    }
}
