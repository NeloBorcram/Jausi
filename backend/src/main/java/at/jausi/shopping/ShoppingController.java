package at.jausi.shopping;

import at.jausi.account.CurrentAccount;
import at.jausi.feature.ShoppingAccess;
import at.jausi.web.ApiException;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/shopping-lists")
class ShoppingController {
    private final CurrentAccount account;
    private final ShoppingAccess access;
    private final ShoppingService shopping;

    ShoppingController(CurrentAccount account, ShoppingAccess access, ShoppingService shopping) {
        this.account = account;
        this.access = access;
        this.shopping = shopping;
    }

    @GetMapping
    List<ListSummary> list() {
        return shopping.list(actor());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    ListDetail create(@RequestBody ListInput input) {
        return shopping.create(actor(), input);
    }

    @GetMapping("/{listId}")
    ListDetail detail(@PathVariable long listId) {
        return shopping.detail(actor(), listId);
    }

    @PutMapping("/{listId}")
    ListDetail rename(@PathVariable long listId, @RequestBody ListInput input) {
        return shopping.rename(actor(), listId, input);
    }

    @DeleteMapping("/{listId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long listId) {
        shopping.delete(actor(), listId);
    }

    @PostMapping("/{listId}/finish")
    ListDetail finish(@PathVariable long listId, @RequestBody(required = false) FinishInput input) {
        return shopping.finish(actor(), listId, input == null ? null : input.pantry());
    }

    @PutMapping("/{listId}/retention")
    ListDetail retention(@PathVariable long listId, @RequestBody RetentionInput input) {
        if (input == null || input.keepActive() == null)
            throw ApiException.validation("keepActive", "REQUIRED");
        return shopping.retention(actor(), listId, input.keepActive());
    }

    @DeleteMapping("/{listId}/received")
    ListDetail clearReceived(@PathVariable long listId) {
        return shopping.clearReceived(actor(), listId);
    }

    @PostMapping("/{listId}/items")
    ListDetail add(@PathVariable long listId, @RequestBody BatchInput input) {
        return shopping.add(actor(), listId, input);
    }

    @PutMapping("/{listId}/items/{itemId}")
    ListDetail edit(
            @PathVariable long listId, @PathVariable long itemId, @RequestBody ItemEdit input) {
        return shopping.edit(actor(), listId, itemId, input);
    }

    @PatchMapping("/{listId}/items/{itemId}")
    ListDetail check(
            @PathVariable long listId, @PathVariable long itemId, @RequestBody CheckInput input) {
        return shopping.check(actor(), listId, itemId, input);
    }

    @DeleteMapping("/{listId}/items/{itemId}")
    ListDetail remove(@PathVariable long listId, @PathVariable long itemId) {
        return shopping.remove(actor(), listId, itemId);
    }

    private long actor() {
        long id = account.id();
        access.requireEnabled();
        if (id <= 0) throw ApiException.notFound("Shopping list not found.");
        return id;
    }

    record ListInput(String name) {}

    record ListSummary(
            long id,
            String name,
            long itemCount,
            long checkedCount,
            ShoppingListAuthority.Role access,
            boolean archived,
            boolean shared,
            boolean keepActive) {}

    record ListDetail(
            long id,
            String name,
            List<ItemDetail> items,
            ShoppingListAuthority.Role access,
            boolean archived,
            boolean shared,
            boolean keepActive) {}

    enum PantryDestination {
        PERSONAL,
        HOUSEHOLD
    }

    record FinishInput(PantryDestination pantry) {}

    record RetentionInput(Boolean keepActive) {}

    record BatchInput(List<ItemInput> items) {}

    record ItemInput(
            Long ingredientId,
            String name,
            ShoppingCategory category,
            String quantityText,
            BigDecimal amount,
            ShoppingQuantity.Unit unit,
            BigDecimal stockAmount,
            BigDecimal packSize) {}

    record ItemEdit(
            ShoppingCategory category,
            String quantityText,
            BigDecimal amount,
            ShoppingQuantity.Unit unit,
            BigDecimal stockAmount,
            BigDecimal packSize,
            Boolean checked) {}

    record CheckInput(Boolean checked) {}

    record ItemDetail(
            long id,
            Long ingredientId,
            String name,
            ShoppingCategory category,
            String quantityText,
            BigDecimal amount,
            ShoppingQuantity.Unit unit,
            BigDecimal stockAmount,
            BigDecimal packSize,
            BigDecimal missingAmount,
            Long packages,
            boolean checked,
            boolean received) {}
}
