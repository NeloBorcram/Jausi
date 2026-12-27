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
import java.util.Objects;

@Entity
@Table(name = "shopping_item")
class ShoppingItemRow {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "list_id", nullable = false, updatable = false)
    private long listId;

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

    @Column(name = "stock_amount", precision = 13, scale = 3)
    private BigDecimal stockAmount;

    @Column(name = "pack_size", precision = 13, scale = 3)
    private BigDecimal packSize;

    @Column(nullable = false)
    private boolean checked;

    @Column(nullable = false)
    private boolean received;

    boolean received() {
        return received;
    }

    void receive() {
        received = true;
    }

    protected ShoppingItemRow() {}

    ShoppingItemRow(
            long listId,
            Long ingredientId,
            String customName,
            ShoppingCategory category,
            ShoppingQuantity quantity) {
        this.listId = listId;
        this.ingredientId = ingredientId;
        this.customName = customName;
        replace(category, quantity, false);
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

    boolean checked() {
        return checked;
    }

    ShoppingQuantity quantity() {
        return new ShoppingQuantity(quantityText, amount, unit, stockAmount, packSize);
    }

    boolean matches(
            Long otherIngredientId,
            String otherName,
            ShoppingCategory otherCategory,
            ShoppingQuantity otherQuantity) {
        if (checked
                || !Objects.equals(ingredientId, otherIngredientId)
                || !quantity().compatible(otherQuantity)) return false;
        if (ingredientId != null) return true;
        return category == otherCategory
                && customName.toLowerCase(Locale.ROOT).equals(otherName.toLowerCase(Locale.ROOT));
    }

    void replace(ShoppingCategory category, ShoppingQuantity quantity, boolean checked) {
        this.category = category;
        this.quantityText = quantity.quantityText();
        this.amount = quantity.amount();
        this.unit = quantity.unit();
        this.stockAmount = quantity.stockAmount();
        this.packSize = quantity.packSize();
        this.checked = checked;
    }

    void setChecked(boolean checked) {
        this.checked = checked;
    }
}
