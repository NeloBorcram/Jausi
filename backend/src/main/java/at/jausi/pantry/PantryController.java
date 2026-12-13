package at.jausi.pantry;

import at.jausi.account.CurrentAccount;
import at.jausi.catalog.Ingredient;
import at.jausi.web.Language;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Pantry of the current account (US-01 to US-03, /api/pantry per api/openapi.yaml). */
@RestController
@RequestMapping("/api/pantry")
class PantryController {
    private final PantryService pantry;
    private final CurrentAccount currentAccount;

    PantryController(PantryService pantry, CurrentAccount currentAccount) {
        this.pantry = pantry;
        this.currentAccount = currentAccount;
    }

    @GetMapping
    List<PantryItemResponse> list() {
        Language language = Language.current();
        return pantry.list(currentAccount.id(), language).stream()
                .map(i -> PantryItemResponse.of(i, language))
                .toList();
    }

    @PutMapping("/{ingredientId}")
    PantryItemResponse add(@PathVariable long ingredientId) {
        return PantryItemResponse.of(
                pantry.add(currentAccount.id(), ingredientId), Language.current());
    }

    @DeleteMapping("/{ingredientId}")
    ResponseEntity<Void> remove(@PathVariable long ingredientId) {
        pantry.remove(currentAccount.id(), ingredientId);
        return ResponseEntity.noContent().build();
    }

    /** Schema PantryItem of api/openapi.yaml. */
    record PantryItemResponse(long ingredientId, String name) {
        static PantryItemResponse of(Ingredient ingredient, Language language) {
            return new PantryItemResponse(ingredient.getId(), ingredient.getName(language));
        }
    }
}
