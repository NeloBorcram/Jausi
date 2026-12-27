package at.jausi.recipes;

import at.jausi.feature.StarterCatalogAccess;
import at.jausi.recipes.RecipeController.RecipeInput;
import at.jausi.recipes.RecipeController.RecipeResponse;
import at.jausi.web.ApiException;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class StarterCopyController {
    private final RecipeService recipes;
    private final StarterCatalogAccess access;

    StarterCopyController(RecipeService recipes, StarterCatalogAccess access) {
        this.recipes = recipes;
        this.access = access;
    }

    @GetMapping("/api/recipes/starter/{starterKey}")
    ResponseEntity<RecipeResponse> read(@PathVariable String starterKey) {
        long account = access.requireEnabled();
        validateKey(starterKey);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(recipes.showStarterCopy(account, starterKey));
    }

    @PutMapping("/api/recipes/starter/{starterKey}")
    ResponseEntity<RecipeResponse> save(
            @PathVariable String starterKey, @RequestBody RecipeInput input) {
        long account = access.requireEnabled();
        validateKey(starterKey);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(recipes.saveStarterCopy(account, starterKey, input));
    }

    private static void validateKey(String key) {
        if (key.length() > 80 || !key.matches("[a-z0-9]+(?:-[a-z0-9]+)*")) {
            throw ApiException.validation("starterKey", "INVALID");
        }
    }
}
