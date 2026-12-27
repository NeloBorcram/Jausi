package at.jausi.shopping;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.Locale;

@Entity
@Table(name = "shopping_favorite")
class ShoppingFavoriteRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false, updatable = false)
    private long accountId;

    @Column(name = "identity_key", nullable = false, updatable = false)
    private String identityKey;

    @Column(name = "ingredient_id", updatable = false)
    private Long ingredientId;

    @Column(name = "custom_name", updatable = false)
    private String customName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, columnDefinition = "text")
    private ShoppingCategory category;

    @Column(name = "quantity_text")
    private String quantityText;

    @Column(precision = 13, scale = 3)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(columnDefinition = "text")
    private ShoppingQuantity.Unit unit;

    @Column(name = "pack_size", precision = 13, scale = 3)
    private BigDecimal packSize;

    protected ShoppingFavoriteRow() {}

    ShoppingFavoriteRow(long actor, ShoppingItemRow item) {
        this.accountId = actor;
        this.identityKey = identity(item);
        this.ingredientId = item.ingredientId();
        this.customName = item.customName();
        this.category = item.category();
        ShoppingQuantity quantity = item.quantity();
        this.quantityText = quantity.quantityText();
        this.amount = quantity.amount();
        this.unit = quantity.unit();
        this.packSize = quantity.packSize();
    }

    static String identity(ShoppingItemRow item) {
        return item.ingredientId() != null
                ? "ingredient:" + item.ingredientId()
                : "custom:"
                        + item.category().name()
                        + ":"
                        + item.customName().toLowerCase(Locale.ROOT);
    }

    Long id() {
        return id;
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

    String quantityText() {
        return quantityText;
    }

    BigDecimal amount() {
        return amount;
    }

    ShoppingQuantity.Unit unit() {
        return unit;
    }

    BigDecimal packSize() {
        return packSize;
    }
}
