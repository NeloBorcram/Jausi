package at.jausi.shopping;

import at.jausi.account.CurrentAccount;
import at.jausi.feature.ShoppingAccess;
import at.jausi.web.ApiException;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class ShoppingHistoryController {
    private final CurrentAccount account;
    private final ShoppingAccess access;
    private final ShoppingHistory history;

    ShoppingHistoryController(
            CurrentAccount account, ShoppingAccess access, ShoppingHistory history) {
        this.account = account;
        this.access = access;
        this.history = history;
    }

    @GetMapping("/api/shopping-history")
    ResponseEntity<List<ShoppingHistory.HistoryItem>> search(@RequestParam String search) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(history.search(actor(), search));
    }

    @DeleteMapping("/api/shopping-history")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void clear() {
        history.clear(actor());
    }

    private long actor() {
        long actor = account.id();
        access.requireEnabled();
        if (actor <= 0) throw ApiException.notFound("Shopping history not found.");
        return actor;
    }
}
