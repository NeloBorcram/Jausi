package at.jausi.catalog;

import at.jausi.web.Input;
import at.jausi.web.Language;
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
    private final IngredientRepository ingredients;

    IngredientCatalog(IngredientRepository ingredients) {
        this.ingredients = ingredients;
    }

    /**
     * Ingredient suggestions (US-13): all ingredients whose name contains the text, ignoring case,
     * ranked as exact name, name starting with the text, a later word starting with it, any other
     * match; each tier in alphabetical order. Names, search and order follow the language.
     * A missing or blank text returns the whole catalog.
     */
    @Transactional(readOnly = true)
    public List<Ingredient> suggest(String text) {
        return suggest(text, Language.current());
    }

    /** Suggestions for the text in the given language; see {@link #suggest(String)}. */
    @Transactional(readOnly = true)
    public List<Ingredient> suggest(String text, Language language) {
        boolean all = text == null || text.isBlank();
        if (language == Language.DE && all) {
            return ingredients.findAllSortedByName();
        }
        if (!all && Input.hasControlCharacters(text)) {
            // No ingredient name contains control characters (and PostgreSQL rejects NUL in parameters).
            return List.of();
        }
        Collator collator = language.collator();
        Comparator<Ingredient> byName = Comparator.comparing((Ingredient i) -> i.getName(language), collator);
        if (all) {
            return ingredients.findAll().stream().sorted(byName).toList();
        }
        String needle = text.toLowerCase(Locale.ROOT);
        List<Ingredient> matches = language == Language.DE
            ? ingredients.findByNameContainingSortedByName(text)
            : ingredients.findAll().stream()
                .filter(i -> i.getName(language).toLowerCase(Locale.ROOT).contains(needle))
                .toList();
        return matches.stream()
            .sorted(Comparator.comparingInt((Ingredient i) -> rank(i.getName(language), needle)).thenComparing(byName))
            .toList();
    }

    /**
     * Rank of a matching name for the lower-case text: 0 exact name, 1 name starts with it,
     * 2 a later word (after a space or hyphen) starts with it, 3 any other match.
     */
    private static int rank(String name, String needle) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.equals(needle)) {
            return 0;
        }
        if (lower.startsWith(needle)) {
            return 1;
        }
        int from = 1;
        while (true) {
            int at = lower.indexOf(needle, from);
            if (at < 0) {
                return 3;
            }
            if (lower.charAt(at - 1) == ' ' || lower.charAt(at - 1) == '-') {
                return 2;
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
