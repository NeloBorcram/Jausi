package at.jausi.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import org.hibernate.annotations.Immutable;

/** Extra search term of a catalog ingredient in one language (#197); maintained via migrations. */
@Entity
@Immutable
@Table(name = "ingredient_synonym")
@IdClass(IngredientSynonym.Key.class)
class IngredientSynonym {
    @Id
    private String language;

    @Id
    private String term;

    @Column(name = "ingredient_id", nullable = false)
    private Long ingredientId;

    protected IngredientSynonym() {
    }

    Long getIngredientId() {
        return ingredientId;
    }

    String getTerm() {
        return term;
    }

    /** Primary key: a term is unique per language. */
    record Key(String language, String term) implements Serializable {
    }
}
