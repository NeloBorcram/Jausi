package at.jausi.pantry;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/** One catalog ingredient in an account's pantry, without quantity (docs/datenmodell.md). */
@Entity
@IdClass(PantryItemId.class)
@Table(name = "pantry_item")
public class PantryItem {
    @Id
    @Column(name = "account_id")
    private Long accountId;

    @Id
    @Column(name = "ingredient_id")
    private Long ingredientId;

    protected PantryItem() {
    }

    public PantryItem(Long accountId, Long ingredientId) {
        this.accountId = accountId;
        this.ingredientId = ingredientId;
    }

    public Long getAccountId() {
        return accountId;
    }

    public Long getIngredientId() {
        return ingredientId;
    }
}
