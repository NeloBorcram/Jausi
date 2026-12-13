package at.jausi.catalog;

import at.jausi.web.Language;
import com.fasterxml.jackson.annotation.JsonInclude;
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
        return catalog.suggestWithHints(search).stream()
                .map(s -> IngredientResponse.of(s, language))
                .toList();
    }

    /** Schema Ingredient of api/openapi.yaml; keeps the contract independent of the entity. */
    record IngredientResponse(
            long id,
            String name,
            @JsonInclude(JsonInclude.Include.NON_NULL) String matchedSynonym) {
        static IngredientResponse of(IngredientCatalog.Suggestion suggestion, Language language) {
            Ingredient ingredient = suggestion.ingredient();
            return new IngredientResponse(
                    ingredient.getId(), ingredient.getName(language), suggestion.matchedSynonym());
        }
    }
}
