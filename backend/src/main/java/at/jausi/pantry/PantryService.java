package at.jausi.pantry;

import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import java.util.Comparator;
import java.util.List;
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

    /**
     * All pantry items of the account, sorted alphabetically by ingredient name in the language
     * (US-02).
     */
    @Transactional(readOnly = true)
    List<Ingredient> list(long accountId, Language language) {
        List<Long> ids =
                items.findByAccountId(accountId).stream().map(PantryItem::getIngredientId).toList();
        if (ids.isEmpty()) {
            return List.of();
        }
        return catalog.findAll(ids).stream()
                .sorted(Comparator.comparing(i -> i.getName(language), language.collator()))
                .toList();
    }

    /** Puts a catalog ingredient into the pantry; adding it again changes nothing (US-01). */
    @Transactional
    Ingredient add(long accountId, long ingredientId) {
        Ingredient ingredient =
                catalog.findAll(List.of(ingredientId)).stream()
                        .findFirst()
                        .orElseThrow(() -> ApiException.notFound("Ingredient not in catalog."));
        items.insertIfAbsent(accountId, ingredientId);
        return ingredient;
    }

    /** Removes the ingredient; an absent one is not an error (US-03). */
    @Transactional
    void remove(long accountId, long ingredientId) {
        items.deleteItem(accountId, ingredientId);
    }
}
