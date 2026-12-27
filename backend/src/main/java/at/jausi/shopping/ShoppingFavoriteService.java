package at.jausi.shopping;

import at.jausi.account.AccountWriteLock;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.shopping.ShoppingFavoriteController.FavoriteDetail;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Private, account-scoped favorite templates independent of the source shopping list. */
@Service
class ShoppingFavoriteService {
    private static final int MAX_FAVORITES = 100;
    private final AccountWriteLock accountLock;
    private final ShoppingFavoriteRepository favorites;
    private final ShoppingListRepository lists;
    private final ShoppingItemRepository items;
    private final IngredientCatalog catalog;

    ShoppingFavoriteService(
            AccountWriteLock accountLock,
            ShoppingFavoriteRepository favorites,
            ShoppingListRepository lists,
            ShoppingItemRepository items,
            IngredientCatalog catalog) {
        this.accountLock = accountLock;
        this.favorites = favorites;
        this.lists = lists;
        this.items = items;
        this.catalog = catalog;
    }

    @Transactional(readOnly = true)
    List<FavoriteDetail> list(long actor) {
        return detail(actor);
    }

    @Transactional
    List<FavoriteDetail> star(long actor, long listId, long itemId) {
        // Account before list: serialize favorite quota/identity and protect source rows.
        if (!accountLock.acquire(actor)) throw notFound();
        ShoppingListRow list =
                lists.findForUpdateByIdAndAccountId(listId, actor)
                        .orElseThrow(ShoppingFavoriteService::notFound);
        ShoppingItemRow item =
                items.findByListIdOrderById(list.id()).stream()
                        .filter(row -> row.id() == itemId)
                        .findFirst()
                        .orElseThrow(ShoppingFavoriteService::notFound);
        // Repeated star stays idempotent and does not silently change a saved template.
        if (!favorites.existsByAccountIdAndIdentityKey(actor, ShoppingFavoriteRow.identity(item))) {
            if (favorites.countByAccountId(actor) >= MAX_FAVORITES) {
                throw ApiException.conflict("Shopping favorite limit reached.");
            }
            favorites.save(new ShoppingFavoriteRow(actor, item));
        }
        return detail(actor);
    }

    @Transactional
    List<FavoriteDetail> unstar(long actor, long favoriteId) {
        if (!accountLock.acquire(actor)) throw notFound();
        favorites.delete(
                favorites
                        .findByIdAndAccountId(favoriteId, actor)
                        .orElseThrow(ShoppingFavoriteService::notFound));
        return detail(actor);
    }

    private List<FavoriteDetail> detail(long actor) {
        List<ShoppingFavoriteRow> rows = favorites.findByAccountIdOrderByIdDesc(actor);
        List<Long> ids =
                rows.stream()
                        .map(ShoppingFavoriteRow::ingredientId)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList();
        Map<Long, Ingredient> ingredients =
                ids.isEmpty()
                        ? Map.of()
                        : catalog.findAll(ids).stream()
                                .collect(
                                        Collectors.toMap(
                                                Ingredient::getId, ingredient -> ingredient));
        Language language = Language.current();
        return rows.stream()
                .map(row ->
                        new FavoriteDetail(
                                row.id(),
                                row.ingredientId(),
                                row.ingredientId() == null
                                        ? row.customName()
                                        : ingredients.get(row.ingredientId()).getName(language),
                                row.category(),
                                row.quantityText(),
                                row.amount(),
                                row.unit(),
                                row.packSize()))
                .toList();
    }

    private static ApiException notFound() {
        return ApiException.notFound("Shopping favorite or item not found.");
    }
}
