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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Private vocabulary, not purchase or consumption history. */
@Service
class ShoppingHistory {
    private static final int LIMIT = 12;
    private static final int MAX_HISTORY = 1000;
    private final JdbcTemplate jdbc;
    private final IngredientCatalog catalog;
    private final AccountWriteLock accountLock;

    ShoppingHistory(JdbcTemplate jdbc, IngredientCatalog catalog, AccountWriteLock accountLock) {
        this.jdbc = jdbc;
        this.catalog = catalog;
        this.accountLock = accountLock;
    }

    /** Caller holds the account lock and transaction; only successful adds become history. */
    void record(long actor, Long ingredientId, String name, ShoppingCategory category) {
        String key =
                ingredientId == null
                        ? "custom:" + name.toLowerCase(Locale.ROOT)
                        : "ingredient:" + ingredientId;
        jdbc.update(
                """
                insert into shopping_history
                    (account_id, identity_key, ingredient_id, custom_name, category, uses)
                values (?, ?, ?, ?, ?, 1)
                on conflict (account_id, identity_key) do update set
                    custom_name = excluded.custom_name, category = excluded.category,
                    uses = case when shopping_history.uses < 2147483647
                        then shopping_history.uses + 1 else shopping_history.uses end,
                    last_used = now()
                """,
                actor,
                key,
                ingredientId,
                name,
                category.name());
    }

    void trim(long actor) {
        jdbc.update(
                """
                delete from shopping_history where account_id = ? and identity_key in (
                    select identity_key from shopping_history where account_id = ?
                    order by last_used desc, uses desc, identity_key offset ?
                )
                """,
                actor,
                actor,
                MAX_HISTORY);
    }

    @Transactional
    void clear(long actor) {
        if (!accountLock.acquire(actor))
            throw ApiException.notFound("Shopping history not found.");
        jdbc.update("delete from shopping_history where account_id = ?", actor);
    }

    @Transactional(readOnly = true)
    List<HistoryItem> search(long actor, String search) {
        String term = search == null ? "" : search.strip().toLowerCase(Locale.ROOT);
        if (term.isEmpty() || term.length() > 100 || Input.hasControlOrLineBreak(term)) {
            throw ApiException.validation("search", "INVALID");
        }
        var rows =
                jdbc.query(
                        """
                        select ingredient_id, custom_name, category, uses from shopping_history
                        where account_id = ?
                        order by uses desc, last_used desc, identity_key
                        """,
                        (rs, ignored) ->
                                new HistoryItem(
                                        rs.getObject("ingredient_id", Long.class),
                                        rs.getString("custom_name"),
                                        ShoppingCategory.valueOf(rs.getString("category")),
                                        rs.getInt("uses")),
                        actor);
        List<Long> ids =
                rows.stream()
                        .map(HistoryItem::ingredientId)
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
                        row.ingredientId() == null
                                ? row
                                : new HistoryItem(
                                        row.ingredientId(),
                                        ingredients.get(row.ingredientId()).getName(language),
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
