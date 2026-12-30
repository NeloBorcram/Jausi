package at.jausi.recipes;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Recipe in an account's archive together with its recipe ingredients (docs/datenmodell.md). */
@Entity
@Table(name = "recipe")
public class Recipe {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "account_id", nullable = false, updatable = false)
    private Long accountId;

    @Column(name = "starter_key", length = 80, updatable = false)
    private String starterKey;

    @Column(nullable = false)
    private String name;

    @Column(name = "normalized_name", nullable = false)
    private String normalizedName;

    @Column(nullable = false)
    private String instructions;

    @Column
    @JdbcTypeCode(SqlTypes.SMALLINT)
    private Integer servings;

    @Column(name = "cooking_json", columnDefinition = "text")
    private String cookingJson;

    String getCookingJson() {
        return cookingJson;
    }

    void setCookingJson(String value) {
        cookingJson = value;
    }

    @Column(name = "preparation_minutes")
    private Integer preparationMinutes;

    @ElementCollection
    @CollectionTable(name = "recipe_ingredient", joinColumns = @JoinColumn(name = "recipe_id"))
    private Set<RecipeIngredient> ingredients = new LinkedHashSet<>();

    protected Recipe() {}

    public Recipe(Long accountId, String name, String instructions) {
        this.accountId = accountId;
        setName(name);
        this.instructions = instructions;
    }

    void linkStarter(String key) {
        this.starterKey = key;
    }

    /** Stores the name without surrounding whitespace and recomputes normalizedName. */
    public void setName(String name) {
        this.name = name.strip();
        this.normalizedName = normalize(name);
    }

    public static String normalize(String name) {
        return name.strip().toLowerCase(Locale.ROOT);
    }

    public void setInstructions(String instructions) {
        this.instructions = instructions;
    }

    /**
     * Adds an ingredient or replaces its quantity; each ingredient appears at most once per recipe.
     */
    public void addIngredient(Long ingredientId, String quantity) {
        ingredients.removeIf(ingredient -> ingredient.getIngredientId().equals(ingredientId));
        ingredients.add(new RecipeIngredient(ingredientId, quantity));
    }

    public void removeAllIngredients() {
        ingredients.clear();
    }

    public void setServings(Integer servings) {
        this.servings = servings;
    }

    public void setPreparationMinutes(Integer preparationMinutes) {
        this.preparationMinutes = preparationMinutes;
    }

    public Integer getServings() {
        return servings;
    }

    public Integer getPreparationMinutes() {
        return preparationMinutes;
    }

    public Long getId() {
        return id;
    }

    public Long getAccountId() {
        return accountId;
    }

    public String getName() {
        return name;
    }

    public String getNormalizedName() {
        return normalizedName;
    }

    public String getInstructions() {
        return instructions;
    }

    public Set<RecipeIngredient> getIngredients() {
        return Collections.unmodifiableSet(ingredients);
    }
}
