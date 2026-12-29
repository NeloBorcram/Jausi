package at.jausi.recipes;

import at.jausi.account.CurrentAccount;
import at.jausi.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class RecipeImportController {
    private final CurrentAccount current;
    private final RecipeImportService imports;
    private final boolean enabled;

    RecipeImportController(
            CurrentAccount current,
            RecipeImportService imports,
            @Value("${jausi.recipe-import.enabled:false}") boolean enabled) {
        this.current = current;
        this.imports = imports;
        this.enabled = enabled;
    }

    @PostMapping("/api/v1/recipe-imports/preview")
    ResponseEntity<RecipeImportService.Preview> preview(@RequestBody JsonNode document) {
        requireEnabled();
        current.id();
        return noStore(imports.preview(document));
    }

    @PostMapping("/api/v1/recipe-imports")
    ResponseEntity<RecipeController.RecipeResponse> confirm(@RequestBody JsonNode confirmation) {
        requireEnabled();
        return noStore(imports.confirm(current.id(), confirmation));
    }

    @GetMapping("/api/v1/recipe-imports/{id}/export")
    ResponseEntity<RecipeImportFormat.Document> export(@PathVariable long id) {
        requireEnabled();
        return noStore(imports.export(current.id(), id));
    }

    private void requireEnabled() {
        if (!enabled) throw ApiException.notFound("Recipe import unavailable.");
    }

    static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
