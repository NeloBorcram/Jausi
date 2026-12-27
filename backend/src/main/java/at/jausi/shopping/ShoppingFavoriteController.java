package at.jausi.shopping;

import at.jausi.account.CurrentAccount;
import at.jausi.feature.ShoppingAccess;
import at.jausi.web.ApiException;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class ShoppingFavoriteController {
    private final CurrentAccount account;
    private final ShoppingAccess access;
    private final ShoppingFavoriteService favorites;

    ShoppingFavoriteController(
            CurrentAccount account, ShoppingAccess access, ShoppingFavoriteService favorites) {
        this.account = account;
        this.access = access;
        this.favorites = favorites;
    }

    @GetMapping("/shopping-favorites")
    ResponseEntity<List<FavoriteDetail>> list() {
        return privateResponse(favorites.list(actor()));
    }

    @PostMapping("/shopping-lists/{listId}/items/{itemId}/favorite")
    ResponseEntity<List<FavoriteDetail>> star(
            @PathVariable long listId, @PathVariable long itemId) {
        return privateResponse(favorites.star(actor(), listId, itemId));
    }

    @DeleteMapping("/shopping-favorites/{favoriteId}")
    ResponseEntity<List<FavoriteDetail>> unstar(@PathVariable long favoriteId) {
        return privateResponse(favorites.unstar(actor(), favoriteId));
    }

    private static ResponseEntity<List<FavoriteDetail>> privateResponse(List<FavoriteDetail> data) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
    }

    private long actor() {
        long id = account.id();
        access.requireEnabled();
        if (id <= 0) throw ApiException.notFound("Shopping favorite not found.");
        return id;
    }

    record FavoriteDetail(
            long id,
            Long ingredientId,
            String name,
            ShoppingCategory category,
            String quantityText,
            BigDecimal amount,
            ShoppingQuantity.Unit unit,
            BigDecimal packSize) {}
}
