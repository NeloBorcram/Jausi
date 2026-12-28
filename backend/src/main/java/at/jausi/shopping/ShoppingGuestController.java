package at.jausi.shopping;

import at.jausi.account.CurrentAccount;
import at.jausi.feature.ShoppingAccess;
import at.jausi.web.ApiException;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** No anonymous account operations: the guest API can only read and check the linked list. */
@RestController
class ShoppingGuestController {
    private final CurrentAccount account;
    private final ShoppingAccess access;
    private final ShoppingService shopping;

    ShoppingGuestController(
            CurrentAccount account, ShoppingAccess access, ShoppingService shopping) {
        this.account = account;
        this.access = access;
        this.shopping = shopping;
    }

    @GetMapping("/api/shopping-lists/{listId}/guest-link")
    ResponseEntity<GuestStatus> status(@PathVariable long listId) {
        access.requireEnabled();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(shopping.guestStatus(account.id(), listId));
    }

    @PostMapping("/api/shopping-lists/{listId}/guest-link")
    ResponseEntity<GuestLink> issue(
            @PathVariable long listId, @RequestBody(required = false) GuestDuration input) {
        access.requireOwnerSharingEnabled();
        return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(
                        shopping.issueGuestLink(
                                account.id(),
                                listId,
                                input == null ? null : input.validForHours()));
    }

    @DeleteMapping("/api/shopping-lists/{listId}/guest-link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revoke(@PathVariable long listId) {
        // Revocation is allowed even after the narrower sharing feature was switched off.
        access.requireEnabled();
        shopping.revokeGuestLink(account.id(), listId);
    }

    @GetMapping("/api/shared-shopping")
    ResponseEntity<GuestList> detail(
            @RequestHeader(value = "X-Jausi-Guest-Token", required = false) String capability) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(shopping.guestList(capability));
    }

    @PatchMapping("/api/shared-shopping/items/{itemId}")
    ResponseEntity<GuestList> check(
            @RequestHeader(value = "X-Jausi-Guest-Token", required = false) String capability,
            @PathVariable long itemId,
            @RequestBody JsonNode input) {
        if (input == null
                || !input.isObject()
                || input.size() != 1
                || !input.path("checked").isBoolean()) {
            throw ApiException.validation("checked", "INVALID");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(shopping.guestCheck(capability, itemId, input.path("checked").asBoolean()));
    }

    record GuestDuration(Integer validForHours) {}

    record GuestStatus(Instant expiresAt) {}

    record GuestLink(String token, Instant expiresAt) {
        @Override
        public String toString() {
            return "Guest link (token redacted)";
        }
    }

    record GuestList(Instant expiresAt, List<GuestItem> items) {}

    record GuestItem(
            long id,
            String name,
            ShoppingCategory category,
            String quantityText,
            ShoppingQuantity.Unit unit,
            BigDecimal packSize,
            BigDecimal missingAmount,
            Long packages,
            boolean checked,
            boolean received) {}
}
