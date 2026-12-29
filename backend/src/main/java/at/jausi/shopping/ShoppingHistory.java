package at.jausi.shopping;

import at.jausi.account.AccountWriteLock;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.web.ApiException;
import at.jausi.web.Input;
import at.jausi.web.Language;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Private vocabulary, not purchase or consumption history. */
@Service
class ShoppingHistory {
    private static final int LIMIT = 12;
    private static final int MAX_HISTORY = 1000;
    private final ShoppingHistoryRepository history;
    private final IngredientCatalog catalog;
    private final AccountWriteLock accountLock;

    ShoppingHistory(
            ShoppingHistoryRepository history,
            IngredientCatalog catalog,
            AccountWriteLock accountLock) {
        this.history = history;
        this.catalog = catalog;
        this.accountLock = accountLock;
    }

    /** Caller holds the account lock and transaction; only successful adds become history. */
    void record(long actor, Long ingredientId, String name, ShoppingCategory category) {
        String key =
                ingredientId == null
                        ? "custom:" + name.toLowerCase(Locale.ROOT)
                        : "ingredient:" + ingredientId;
        ShoppingHistoryRow row =
                history.findByAccountIdAndIdentityKey(actor, key)
                        .orElseGet(() -> new ShoppingHistoryRow(actor, key, ingredientId));
        row.record(name, category);
        history.save(row);
    }

    void trim(long actor) {
        if (history.countByAccountId(actor) <= MAX_HISTORY) return;
        List<ShoppingHistoryRow> rows =
                history.findByAccountIdOrderByLastUsedDescUsesDescIdAsc(actor);
        history.deleteAllInBatch(rows.subList(MAX_HISTORY, rows.size()));
    }

    @Transactional
    void clear(long actor) {
        if (!accountLock.acquire(actor)) throw ApiException.notFound("Shopping history not found.");
        history.deleteByAccountId(actor);
    }

    @Transactional(readOnly = true)
    List<HistoryItem> search(long actor, String search) {
        String term = search == null ? "" : search.strip().toLowerCase(Locale.ROOT);
        if (term.isEmpty() || term.length() > 100 || Input.hasControlOrLineBreak(term)) {
            throw ApiException.validation("search", "INVALID");
        }
        List<ShoppingHistoryRow> rows =
                history.findByAccountIdOrderByUsesDescLastUsedDescIdAsc(actor);
        List<Long> ids =
                rows.stream()
                        .map(ShoppingHistoryRow::ingredientId)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList();
        Map<Long, Ingredient> ingredients =
                ids.isEmpty()
                        ? Map.of()
                        : catalog.findAll(ids).stream()
                                .collect(Collectors.toMap(Ingredient::getId, i -> i));
        Language language = Language.current();
        return rows.stream()
                .map(row ->
                        new HistoryItem(
                                row.ingredientId(),
                                row.ingredientId() == null
                                        ? row.customName()
                                        : ingredients.get(row.ingredientId()).getName(language),
                                row.category(),
                                row.uses()))
                .filter(row -> row.name().toLowerCase(Locale.ROOT).contains(term))
                .sorted(
                        Comparator.comparing(
                                row -> !row.name().toLowerCase(Locale.ROOT).startsWith(term)))
                .limit(LIMIT)
                .toList();
    }

    record HistoryItem(Long ingredientId, String name, ShoppingCategory category, int uses) {}
}
