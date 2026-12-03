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
     * ranked as exact name, name starting with the text, a later word starting with it, any other
     * match; each tier in German alphabetical order, at most 20 after ranking. A missing or blank
     * text returns the whole catalog.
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
        // The query returns every match unlimited, so the limit below applies only after ranking.
        List<Ingredient> matches = ingredients.findByNameContainingSortedByName(text);
        return matches.stream()
            .sorted(Comparator.comparingInt((Ingredient i) -> rank(i.getName(), needle)).thenComparing(byName))
            .limit(MAX_SUGGESTIONS)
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
