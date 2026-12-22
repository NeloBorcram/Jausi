package at.jausi.pantry;

import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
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

    /** A catalog ingredient of the pantry and whether it is used up. */
    record Entry(Ingredient ingredient, boolean usedUp) {}

    /**
     * All pantry items of the account, sorted alphabetically by ingredient name in the language
     * (US-02). Used-up ones are included (US-03).
     */
    @Transactional(readOnly = true)
    List<Entry> list(long accountId, Language language) {
        Map<Long, Boolean> usedUp =
                items.findByAccountId(accountId).stream()
                        .collect(
                                Collectors.toMap(
                                        PantryItem::getIngredientId, PantryItem::isUsedUp));
        if (usedUp.isEmpty()) {
            return List.of();
        }
        return catalog.findAll(List.copyOf(usedUp.keySet())).stream()
                .sorted(Comparator.comparing(i -> i.getName(language), language.collator()))
                .map(i -> new Entry(i, usedUp.get(i.getId())))
                .toList();
    }

    /**
     * Puts a catalog ingredient into the pantry; adding it again changes nothing, a used-up one is
     * present again (US-01, US-03).
     */
    @Transactional
    Entry add(long accountId, long ingredientId) {
        return save(accountId, ingredientId, false);
    }

    /** Marks the ingredient as used up; it stays in the list (US-03). */
    @Transactional
    Entry useUp(long accountId, long ingredientId) {
        return save(accountId, ingredientId, true);
    }

    private Entry save(long accountId, long ingredientId, boolean usedUp) {
        Ingredient ingredient =
                catalog.findAll(List.of(ingredientId)).stream()
                        .findFirst()
                        .orElseThrow(() -> ApiException.notFound("Ingredient not in catalog."));
        items.upsert(accountId, ingredientId, usedUp);
        return new Entry(ingredient, usedUp);
    }

    /** Removes the ingredient; an absent one is not an error (US-03). */
    @Transactional
    void remove(long accountId, long ingredientId) {
        items.deleteItem(accountId, ingredientId);
    }
}
