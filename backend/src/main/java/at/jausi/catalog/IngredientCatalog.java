package at.jausi.catalog;

import at.jausi.web.Input;
import at.jausi.web.Language;
import java.text.Collator;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read access to the ingredient catalog for all modules. */
@Service
public class IngredientCatalog {
    private static final int NO_MATCH = Integer.MAX_VALUE;

    private final IngredientRepository ingredients;
    private final IngredientSynonymRepository synonyms;

    IngredientCatalog(IngredientRepository ingredients, IngredientSynonymRepository synonyms) {
        this.ingredients = ingredients;
        this.synonyms = synonyms;
    }

    /**
     * A suggestion; {@code matchedSynonym} is set only when the ingredient was found through a
     * synonym and its catalog name does not contain the text: the best ranked synonym (ties: first
     * in seed order), else null.
     */
    public record Suggestion(Ingredient ingredient, String matchedSynonym) {}

    /** Like {@link #suggest(String, Language)}, with the matched synonym per result. */
    @Transactional(readOnly = true)
    public List<Suggestion> suggestWithHints(String text) {
        Language language = Language.current();
        List<Ingredient> found = suggest(text, language);
        if (text == null || text.isBlank() || found.isEmpty()) {
            return found.stream().map(i -> new Suggestion(i, null)).toList();
        }
        String needle = text.toLowerCase(Locale.ROOT);
        Map<Long, List<String>> terms = synonymsByIngredient(language);
        return found.stream()
                .map(i ->
                        new Suggestion(i, hint(i.getName(language), terms.get(i.getId()), needle)))
                .toList();
    }

    private static String hint(String name, List<String> synonymTerms, String needle) {
        if (synonymTerms == null || name.toLowerCase(Locale.ROOT).contains(needle)) {
            return null;
        }
        String best = null;
        int bestRank = NO_MATCH;
        for (String synonym : synonymTerms) {
            int rank = synonymRank(synonym, needle);
            if (rank < bestRank) {
                best = synonym;
                bestRank = rank;
            }
        }
        return best;
    }

    /**
     * Ingredient suggestions (US-13): all ingredients whose name contains the text or one of whose
     * synonyms (#197) starts with it or has a word starting with it, ignoring case, ranked by the
     * best matching term as exact term, term starting with the text, a later word starting with it,
     * any other match; each tier in alphabetical order by name. Each ingredient appears once under
     * its catalog name. Names, synonyms, search and order follow the language. A missing or blank
     * text returns the whole catalog.
     */
    @Transactional(readOnly = true)
    public List<Ingredient> suggest(String text, Language language) {
        boolean all = text == null || text.isBlank();
        if (language == Language.DE && all) {
            return ingredients.findAllSortedByName();
        }
        if (!all && Input.hasControlCharacters(text)) {
            // No ingredient name contains control characters (and PostgreSQL rejects NUL in
            // parameters).
            return List.of();
        }
        Collator collator = language.collator();
        Comparator<Ingredient> byName =
                Comparator.comparing((Ingredient i) -> i.getName(language), collator);
        if (all) {
            return ingredients.findAll().stream().sorted(byName).toList();
        }
        String needle = text.toLowerCase(Locale.ROOT);
        Map<Long, List<String>> terms = synonymsByIngredient(language);
        Map<Ingredient, Integer> ranks = new HashMap<>();
        for (Ingredient ingredient : ingredients.findAll()) {
            int best = rankOrMiss(ingredient.getName(language), needle);
            for (String synonym : terms.getOrDefault(ingredient.getId(), List.of())) {
                best = Math.min(best, synonymRank(synonym, needle));
            }
            if (best < NO_MATCH) {
                ranks.put(ingredient, best);
            }
        }
        return ranks.keySet().stream()
                .sorted(
                        Comparator.comparingInt((Ingredient i) -> ranks.get(i))
                                .thenComparing(byName))
                .toList();
    }

    /** Synonyms of the language by ingredient id. */
    private Map<Long, List<String>> synonymsByIngredient(Language language) {
        return synonyms.findByLanguage(language.tag()).stream()
                .collect(
                        Collectors.groupingBy(
                                IngredientSynonym::getIngredientId,
                                Collectors.mapping(
                                        IngredientSynonym::getTerm, Collectors.toList())));
    }

    /**
     * A synonym counts only when the text starts it or one of its words (rank 0 to 2), never inside
     * a word.
     */
    private static int synonymRank(String synonym, String needle) {
        int rank = rankOrMiss(synonym, needle);
        return rank <= 2 ? rank : NO_MATCH;
    }

    private static int rankOrMiss(String term, String needle) {
        return term.toLowerCase(Locale.ROOT).contains(needle) ? rank(term, needle) : NO_MATCH;
    }

    /**
     * Rank of a matching name for the lower-case text: 0 exact name, 1 name starts with it, 2 a
     * later word (after a space or hyphen) starts with it, 3 any other match.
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

    /** Exact canonical name or exact synonym only; never choose between multiple matches. */
    @Transactional(readOnly = true)
    public List<Ingredient> exact(String text, Language language) {
        if (text == null || text.isBlank() || Input.hasControlOrLineBreak(text)) return List.of();
        String needle = text.strip().toLowerCase(Locale.ROOT);
        Map<Long, List<String>> terms = synonymsByIngredient(language);
        return ingredients.findAll().stream()
                .filter(ingredient ->
                        ingredient.getName(language).toLowerCase(Locale.ROOT).equals(needle)
                                || terms.getOrDefault(ingredient.getId(), List.of()).stream()
                                        .anyMatch(term ->
                                                term.toLowerCase(Locale.ROOT).equals(needle)))
                .sorted(Comparator.comparing(Ingredient::getId))
                .toList();
    }

    /** Catalog ingredients for the given ids; unknown ids are left out. */
    @Transactional(readOnly = true)
    public List<Ingredient> findAll(Collection<Long> ids) {
        return ingredients.findAllByIdIn(ids);
    }
}
