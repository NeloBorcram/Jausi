package at.jausi.catalog;

import at.jausi.web.Input;
import java.text.Collator;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read access to the ingredient catalog for all modules. */
@Service
public class IngredientCatalog {
    private static final int MAX_SUGGESTIONS = 20;

    private final IngredientRepository ingredients;

    IngredientCatalog(IngredientRepository ingredients) {
        this.ingredients = ingredients;
    }

    /**
     * Ingredient suggestions (US-13): all ingredients whose name contains the text, ignoring case,
     * matches at the start of the name or of a word first, then the rest, each group in German
     * alphabetical order, at most 20. A missing or blank text returns the whole catalog.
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
        Collator german = Collator.getInstance(Locale.GERMAN);
        Comparator<Ingredient> byName = Comparator.comparing(Ingredient::getName, german);
        String needle = text.toLowerCase(Locale.ROOT);
        List<Ingredient> matches = ingredients.findByNameContainingSortedByName(text);
        return matches.stream()
            .sorted(Comparator.comparing((Ingredient i) -> !startsAWord(i.getName(), needle)).thenComparing(byName))
            .limit(MAX_SUGGESTIONS)
            .toList();
    }

    /** Whether the name or one of its words (after a space or hyphen) starts with the lower-case text. */
    private static boolean startsAWord(String name, String needle) {
        String lower = name.toLowerCase(Locale.ROOT);
        int from = 0;
        while (true) {
            int at = lower.indexOf(needle, from);
            if (at < 0) {
                return false;
            }
            if (at == 0 || lower.charAt(at - 1) == ' ' || lower.charAt(at - 1) == '-') {
                return true;
            }
            from = at + 1;
        }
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
