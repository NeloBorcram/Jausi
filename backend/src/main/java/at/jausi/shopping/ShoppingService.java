package at.jausi.shopping;

import at.jausi.account.AccountWriteLock;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.feature.ShoppingAccess;
import at.jausi.household.HouseholdService;
import at.jausi.pantry.PantryReceipt;
import at.jausi.shopping.ShoppingController.BatchInput;
import at.jausi.shopping.ShoppingController.CheckInput;
import at.jausi.shopping.ShoppingController.ItemDetail;
import at.jausi.shopping.ShoppingController.ItemEdit;
import at.jausi.shopping.ShoppingController.ItemInput;
import at.jausi.shopping.ShoppingController.ListDetail;
import at.jausi.shopping.ShoppingController.ListInput;
import at.jausi.shopping.ShoppingController.ListSummary;
import at.jausi.shopping.ShoppingController.PantryDestination;
import at.jausi.shopping.ShoppingGuestController.GuestItem;
import at.jausi.shopping.ShoppingGuestController.GuestLink;
import at.jausi.shopping.ShoppingGuestController.GuestList;
import at.jausi.shopping.ShoppingGuestController.GuestStatus;
import at.jausi.web.ApiException;
import at.jausi.web.Input;
import at.jausi.web.Language;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/** Account-scoped shopping planning. Every mutation serializes on its parent list row. */
@Service
class ShoppingService {
    private static final int MAX_LISTS = 20;
    private static final int MAX_ITEMS = 250;
    private static final int MAX_BATCH = 50;
    private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

    private final AccountWriteLock accountLock;
    private final ShoppingListRepository lists;
    private final ShoppingItemRepository items;
    private final IngredientCatalog catalog;
    private final ShoppingAccess access;
    private final ShoppingListAuthority authority;
    private final ShoppingHistory history;
    private final PantryReceipt pantry;
    private final HouseholdService household;

    ShoppingService(
            AccountWriteLock accountLock,
            ShoppingListRepository lists,
            ShoppingItemRepository items,
            IngredientCatalog catalog,
            ShoppingAccess access,
            ShoppingListAuthority authority,
            ShoppingHistory history,
            PantryReceipt pantry,
            HouseholdService household) {
        this.accountLock = accountLock;
        this.lists = lists;
        this.items = items;
        this.catalog = catalog;
        this.access = access;
        this.authority = authority;
        this.history = history;
        this.pantry = pantry;
        this.household = household;
    }

    @Transactional(readOnly = true)
    List<ListSummary> list(long actor) {
        return lists.summaries(actor).stream()
                .map(row ->
                        new ListSummary(
                                row.getId(),
                                row.getName(),
                                row.getItemCount(),
                                row.getCheckedCount(),
                                ShoppingListAuthority.Role.valueOf(row.getAccessRole()),
                                row.getArchived(),
                                row.getShared(),
                                row.getKeepActive()))
                .toList();
    }

    @Transactional
    ListDetail create(long actor, ListInput input) {
        String name = requiredText(input == null ? null : input.name(), "name");
        // Account lock also serializes concurrent creations competing for the quota.
        if (!accountLock.acquire(actor)) throw notFound();
        if (lists.countByAccountIdAndArchivedFalse(actor) >= MAX_LISTS
                || lists.countByAccountId(actor) >= 100) {
            throw ApiException.conflict("Shopping list limit reached.");
        }
        ShoppingListRow list = lists.save(new ShoppingListRow(actor, name));
        return new ListDetail(
                list.id(),
                list.name(),
                List.of(),
                ShoppingListAuthority.Role.OWNER,
                false,
                false,
                false);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ListDetail detail(long actor, long listId) {
        ShoppingListAuthority.Accessible access = authority.readable(actor, listId);
        return detail(access.list(), items.findByListIdOrderById(listId), access.role());
    }

    @Transactional
    ListDetail rename(long actor, long listId, ListInput input) {
        ShoppingListRow list = locked(actor, listId);
        list.rename(requiredText(input == null ? null : input.name(), "name"));
        return detail(
                list, items.findByListIdOrderById(list.id()), ShoppingListAuthority.Role.OWNER);
    }

    @Transactional
    void delete(long actor, long listId) {
        lists.delete(locked(actor, listId));
    }

    @Transactional
    ListDetail finish(long actor, long listId, PantryDestination destination) {
        if (!accountLock.acquire(actor)) throw notFound();
        ShoppingListRow list = locked(actor, listId);
        List<ShoppingItemRow> rows = items.findByListIdOrderById(listId);
        if (list.archived() && destination == PantryDestination.HOUSEHOLD)
            household.restore(actor, List.of());
        if (!list.archived()) {
            List<ShoppingItemRow> received =
                    rows.stream().filter(row -> row.checked() && !row.received()).toList();
            List<Long> ingredients =
                    received.stream()
                            .filter(ShoppingService::guestVisible)
                            .map(ShoppingItemRow::ingredientId)
                            .filter(Objects::nonNull)
                            .distinct()
                            .toList();
            if (destination == PantryDestination.HOUSEHOLD) {
                household.restore(actor, ingredients);
            } else {
                pantry.restore(actor, ingredients);
            }
            received.forEach(ShoppingItemRow::receive);
            if (!list.keepActive()
                    && !rows.isEmpty()
                    && rows.stream().allMatch(row -> row.checked() || !guestVisible(row))) {
                list.archive();
            }
        }
        return detail(list, rows, ShoppingListAuthority.Role.OWNER);
    }

    @Transactional
    ListDetail retention(long actor, long listId, boolean keepActive) {
        ShoppingListRow list = locked(actor, listId);
        if (list.archived()) throw ApiException.conflict("Shopping list archived.");
        list.keepActive(keepActive);
        return detail(
                list, items.findByListIdOrderById(list.id()), ShoppingListAuthority.Role.OWNER);
    }

    @Transactional
    ListDetail clearReceived(long actor, long listId) {
        ShoppingListRow list = locked(actor, listId);
        if (list.archived()) throw ApiException.conflict("Shopping list archived.");
        List<ShoppingItemRow> rows = new ArrayList<>(items.findByListIdOrderById(listId));
        List<ShoppingItemRow> received = rows.stream().filter(ShoppingItemRow::received).toList();
        items.deleteAll(received);
        rows.removeAll(received);
        return detail(list, rows, ShoppingListAuthority.Role.OWNER);
    }

    private static void requireNotReceived(ShoppingItemRow row) {
        if (row.received()) throw ApiException.conflict("Shopping item already received.");
    }

    @Transactional
    ListDetail add(long actor, long listId, BatchInput input) {
        // Account before list, consistent with favorite writes; serialize private history.
        if (!accountLock.acquire(actor)) throw notFound();
        ShoppingListAuthority.Accessible access = authority.writable(actor, listId);
        ShoppingListRow list = access.list();
        if (input == null
                || input.items() == null
                || input.items().isEmpty()
                || input.items().size() > MAX_BATCH
                || input.items().stream().anyMatch(Objects::isNull)) {
            throw ApiException.validation("items", "INVALID");
        }
        Map<Long, Ingredient> ingredients =
                ingredients(input.items().stream().map(ItemInput::ingredientId).toList());
        // Validate the entire batch before performing any mutation.
        List<Addition> additions =
                input.items().stream()
                        .map(row -> {
                            Long ingredientId = row.ingredientId();
                            String customName = null;
                            if (ingredientId != null) {
                                if (ingredientId <= 0 || !ingredients.containsKey(ingredientId)) {
                                    throw ApiException.validation("ingredientId", "INVALID");
                                }
                            } else {
                                customName = requiredText(row.name(), "name");
                            }
                            return new Addition(
                                    ingredientId,
                                    customName,
                                    requiredCategory(row.category()),
                                    ShoppingQuantity.of(
                                            row.quantityText(),
                                            row.amount(),
                                            row.unit(),
                                            row.stockAmount(),
                                            row.packSize()));
                        })
                        .toList();
        List<ShoppingItemRow> rows = new ArrayList<>(items.findByListIdOrderById(list.id()));
        for (Addition addition : additions) {
            ShoppingItemRow existing =
                    rows.stream()
                            .filter(row ->
                                    row.matches(
                                            addition.ingredientId(),
                                            addition.customName(),
                                            addition.category(),
                                            addition.quantity()))
                            .findFirst()
                            .orElse(null);
            if (existing != null) {
                // A previously chosen category stays with the item until an explicit edit.
                existing.replace(
                        existing.category(), existing.quantity().add(addition.quantity()), false);
            } else {
                if (rows.size() >= MAX_ITEMS)
                    throw ApiException.conflict("Shopping item limit reached.");
                rows.add(
                        items.save(
                                new ShoppingItemRow(
                                        list.id(),
                                        addition.ingredientId(),
                                        addition.customName(),
                                        addition.category(),
                                        addition.quantity())));
            }
            history.record(
                    actor, addition.ingredientId(), addition.customName(), addition.category());
        }
        history.trim(actor);
        return detail(list, rows, access.role());
    }

    @Transactional
    ListDetail edit(long actor, long listId, long itemId, ItemEdit input) {
        ShoppingListAuthority.Accessible access = authority.writable(actor, listId);
        ShoppingListRow list = access.list();
        List<ShoppingItemRow> rows = items.findByListIdOrderById(list.id());
        ShoppingItemRow row = item(rows, itemId);
        requireNotReceived(row);
        if (input == null || input.checked() == null)
            throw ApiException.validation("checked", "REQUIRED");
        ShoppingCategory category = requiredCategory(input.category());
        ShoppingQuantity quantity =
                ShoppingQuantity.of(
                        input.quantityText(),
                        input.amount(),
                        input.unit(),
                        input.stockAmount(),
                        input.packSize());
        if (!input.checked()) requireNoOpenDuplicate(rows, row, category, quantity);
        row.replace(category, quantity, input.checked());
        return detail(list, rows, access.role());
    }

    @Transactional
    ListDetail check(long actor, long listId, long itemId, CheckInput input) {
        ShoppingListAuthority.Accessible access = authority.writable(actor, listId);
        ShoppingListRow list = access.list();
        List<ShoppingItemRow> rows = items.findByListIdOrderById(list.id());
        ShoppingItemRow row = item(rows, itemId);
        requireNotReceived(row);
        if (input == null || input.checked() == null)
            throw ApiException.validation("checked", "REQUIRED");
        if (!input.checked()) requireNoOpenDuplicate(rows, row, row.category(), row.quantity());
        row.setChecked(input.checked());
        return detail(list, rows, access.role());
    }

    @Transactional
    ListDetail remove(long actor, long listId, long itemId) {
        ShoppingListAuthority.Accessible access = authority.writable(actor, listId);
        ShoppingListRow list = access.list();
        List<ShoppingItemRow> rows = new ArrayList<>(items.findByListIdOrderById(list.id()));
        ShoppingItemRow row = item(rows, itemId);
        requireNotReceived(row);
        items.delete(row);
        rows.remove(row);
        return detail(list, rows, access.role());
    }

    @Transactional(readOnly = true)
    GuestStatus guestStatus(long actor, long listId) {
        ShoppingListRow list =
                lists.findByIdAndAccountId(listId, actor).orElseThrow(ShoppingService::notFound);
        return new GuestStatus(list.guestLinkActive(Instant.now()) ? list.guestExpiresAt() : null);
    }

    @Transactional
    GuestLink issueGuestLink(long actor, long listId, Integer validForHours) {
        ShoppingListRow list = locked(actor, listId);
        if (list.archived()) throw ApiException.conflict("Shopping list archived.");
        access.requireOwnerSharingEnabled();
        ShoppingGuestToken.Issued issued = ShoppingGuestToken.issue(Instant.now(), validForHours);
        list.grantGuest(issued.hash(), issued.expiresAt());
        return new GuestLink(issued.secret(), issued.expiresAt());
    }

    @Transactional
    void revokeGuestLink(long actor, long listId) {
        locked(actor, listId).revokeGuest();
    }

    @Transactional
    GuestList guestList(String capability) {
        ShoppingListRow list = guestLocked(capability);
        return guestDetail(list, items.findByListIdOrderById(list.id()));
    }

    @Transactional
    GuestList guestCheck(String capability, long itemId, boolean checked) {
        ShoppingListRow list = guestLocked(capability);
        List<ShoppingItemRow> rows = items.findByListIdOrderById(list.id());
        ShoppingItemRow row = item(rows, itemId);
        requireNotReceived(row);
        if (!guestVisible(row)) throw notFound();
        if (!checked) requireNoOpenDuplicate(rows, row, row.category(), row.quantity());
        row.setChecked(checked);
        return guestDetail(list, rows);
    }

    private ShoppingListRow guestLocked(String capability) {
        String hash = ShoppingGuestToken.hashHeader(capability);
        ShoppingListRow list =
                lists.findForUpdateByGuestTokenHash(hash).orElseThrow(ShoppingService::notFound);
        if (!list.guestLinkActive(Instant.now())) throw notFound();
        access.requireDelegatedOwner(list.accountId());
        return list;
    }

    private static boolean guestVisible(ShoppingItemRow row) {
        var missing = row.quantity().missingAmount();
        // Covered items are never disclosed, even if they had been checked before.
        return missing == null || missing.signum() > 0;
    }

    private GuestList guestDetail(ShoppingListRow list, List<ShoppingItemRow> rows) {
        List<ShoppingItemRow> visible =
                rows.stream().filter(ShoppingService::guestVisible).toList();
        return new GuestList(
                list.guestExpiresAt(),
                detail(list, visible, ShoppingListAuthority.Role.OWNER).items().stream()
                        .map(item ->
                                new GuestItem(
                                        item.id(),
                                        item.name(),
                                        item.category(),
                                        item.quantityText(),
                                        item.unit(),
                                        item.packSize(),
                                        item.missingAmount(),
                                        item.packages(),
                                        item.checked(),
                                        item.received()))
                        .toList());
    }

    private static void requireNoOpenDuplicate(
            List<ShoppingItemRow> rows,
            ShoppingItemRow edited,
            ShoppingCategory category,
            ShoppingQuantity quantity) {
        if (rows.stream()
                .anyMatch(row ->
                        row != edited
                                && row.matches(
                                        edited.ingredientId(),
                                        edited.customName(),
                                        category,
                                        quantity))) {
            throw ApiException.conflict("An open matching item already exists.");
        }
    }

    private ShoppingListRow locked(long actor, long listId) {
        return lists.findForUpdateByIdAndAccountId(listId, actor)
                .orElseThrow(ShoppingService::notFound);
    }

    private static ShoppingItemRow item(List<ShoppingItemRow> rows, long itemId) {
        return rows.stream()
                .filter(row -> row.id() == itemId)
                .findFirst()
                .orElseThrow(ShoppingService::notFound);
    }

    private ListDetail detail(
            ShoppingListRow list, List<ShoppingItemRow> rows, ShoppingListAuthority.Role role) {
        Map<Long, Ingredient> ingredients =
                ingredients(rows.stream().map(ShoppingItemRow::ingredientId).toList());
        Language language = Language.current();
        return new ListDetail(
                list.id(),
                list.name(),
                rows.stream()
                        .map(row -> {
                            ShoppingQuantity quantity = row.quantity();
                            String name =
                                    row.ingredientId() == null
                                            ? row.customName()
                                            : ingredients.get(row.ingredientId()).getName(language);
                            return new ItemDetail(
                                    row.id(),
                                    row.ingredientId(),
                                    name,
                                    row.category(),
                                    quantity.quantityText(),
                                    quantity.amount(),
                                    quantity.unit(),
                                    quantity.stockAmount(),
                                    quantity.packSize(),
                                    quantity.missingAmount(),
                                    quantity.packages(),
                                    row.checked(),
                                    row.received());
                        })
                        .toList(),
                role,
                list.archived(),
                lists.hasMembers(list.id()),
                list.keepActive());
    }

    private Map<Long, Ingredient> ingredients(List<Long> ids) {
        List<Long> distinct = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (distinct.isEmpty()) return Map.of();
        if (distinct.stream().anyMatch(id -> id <= 0 || id > MAX_SAFE_INTEGER)) {
            throw ApiException.validation("ingredientId", "INVALID");
        }
        return catalog.findAll(distinct).stream()
                .collect(Collectors.toMap(Ingredient::getId, ingredient -> ingredient));
    }

    private static ShoppingCategory requiredCategory(ShoppingCategory category) {
        if (category == null) throw ApiException.validation("category", "REQUIRED");
        return category;
    }

    private static String requiredText(String value, String field) {
        if (value == null || value.isBlank()) throw ApiException.validation(field, "REQUIRED");
        if (value.length() > 100) throw ApiException.validation(field, "TOO_LONG");
        if (Input.hasControlOrLineBreak(value))
            throw ApiException.validation(field, "INVALID_CHARACTERS");
        return value.strip();
    }

    private static ApiException notFound() {
        return ApiException.notFound("Shopping list or item not found.");
    }

    private record Addition(
            Long ingredientId,
            String customName,
            ShoppingCategory category,
            ShoppingQuantity quantity) {}
}
