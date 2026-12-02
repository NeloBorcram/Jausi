package at.jausi.catalog;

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
    List<Ingredient> search(@RequestParam(required = false) String search) {
        return catalog.suggest(search);
    }
}
