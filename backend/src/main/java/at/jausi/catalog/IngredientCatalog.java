package at.jausi.catalog;

import at.jausi.web.Input;
import java.util.Collection;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read access to the ingredient catalog for all modules. */
@Service
public class IngredientCatalog {
    private final IngredientRepository ingredients;

    IngredientCatalog(IngredientRepository ingredients) {
        this.ingredients = ingredients;
    }

    /**
     * Ingredient suggestions (US-13): all ingredients whose name contains the text, ignoring case,
     * sorted alphabetically. A missing or blank text returns the whole catalog.
     */
    @Transactional(readOnly = true)
    public List<Ingredient> suggest(String text) {
        if (text == null || text.isBlank()) {
            return ingredients.findAllSortedByName();
        }
        if (Input.hasControlCharacters(text)) {
            // No ingredient name contains control characters (and PostgreSQL rejects NUL in parameters).
            return List.of();
        }
        return ingredients.findByNameContainingSortedByName(text);
    }

    /** Whether the id belongs to a catalog ingredient; used for NOT_IN_CATALOG checks. */
    @Transactional(readOnly = true)
    public boolean contains(long id) {
        return ingredients.existsById(id);
    }

    /** Catalog ingredients for the given ids; unknown ids are left out. */
    @Transactional(readOnly = true)
    public List<Ingredient> findAll(Collection<Long> ids) {
        return ingredients.findAllByIdIn(ids);
    }
}
