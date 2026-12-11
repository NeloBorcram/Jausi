package at.jausi.catalog;

import at.jausi.web.Language;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Ingredient suggestions from the catalog (US-13, GET /api/ingredients). */
@RestController
class IngredientController {
    private final IngredientCatalog catalog;

    IngredientController(IngredientCatalog catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/api/ingredients")
    List<IngredientResponse> search(@RequestParam(required = false) String search) {
        Language language = Language.current();
        return catalog.suggest(search).stream().map(i -> IngredientResponse.of(i, language)).toList();
    }

    /** Schema Ingredient of api/openapi.yaml; keeps the contract independent of the entity. */
    record IngredientResponse(long id, String name) {
        static IngredientResponse of(Ingredient ingredient, Language language) {
            return new IngredientResponse(ingredient.getId(), ingredient.getName(language));
        }
    }
}
