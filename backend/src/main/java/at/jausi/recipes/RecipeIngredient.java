package at.jausi.recipes;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.util.Objects;

/** Ingredient of a recipe with an optional free-text quantity. */
@Embeddable
public class RecipeIngredient {
    @Column(name = "ingredient_id", nullable = false)
    private Long ingredientId;

    @Column(name = "quantity")
    private String quantity;

    protected RecipeIngredient() {}

    public RecipeIngredient(Long ingredientId, String quantity) {
        this.ingredientId = ingredientId;
        this.quantity = quantity;
    }

    public Long getIngredientId() {
        return ingredientId;
    }

    public String getQuantity() {
        return quantity;
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof RecipeIngredient that
                && Objects.equals(ingredientId, that.ingredientId)
                && Objects.equals(quantity, that.quantity);
    }

    @Override
    public int hashCode() {
        return Objects.hash(ingredientId, quantity);
    }
}
