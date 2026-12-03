package at.jausi.pantry;

import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.web.ApiException;
import java.text.Collator;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Pantry of one account (US-01 to US-03). The account always comes from the caller's session. */
@Service
class PantryService {
    private final PantryItemRepository items;
    private final IngredientCatalog catalog;

    PantryService(PantryItemRepository items, IngredientCatalog catalog) {
        this.items = items;
        this.catalog = catalog;
    }

    /** All pantry items of the account, sorted alphabetically by ingredient name (US-02). */
    @Transactional(readOnly = true)
    List<Ingredient> list(long accountId) {
        List<Long> ids = items.findByAccountId(accountId).stream().map(PantryItem::getIngredientId).toList();
        if (ids.isEmpty()) {
            return List.of();
        }
        Collator collator = Collator.getInstance(Locale.GERMAN);
        return catalog.findAll(ids).stream()
            .sorted(Comparator.comparing(Ingredient::getName, collator))
            .toList();
    }

    /** Puts a catalog ingredient into the pantry; adding it again changes nothing (US-01). */
    @Transactional
    Ingredient add(long accountId, long ingredientId) {
        Ingredient ingredient = catalog.findAll(List.of(ingredientId)).stream().findFirst()
            .orElseThrow(() -> ApiException.notFound("Ingredient not in catalog."));
        if (!items.existsByAccountIdAndIngredientId(accountId, ingredientId)) {
            items.save(new PantryItem(accountId, ingredientId));
        }
        return ingredient;
    }

    /** Removes the ingredient; an absent one is not an error (US-03). */
    @Transactional
    void remove(long accountId, long ingredientId) {
        items.deleteById(new PantryItemId(accountId, ingredientId));
    }
}
