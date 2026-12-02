package at.jausi.catalog;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Ingredient suggestions from the catalog (US-13, GET /api/ingredients). */
@RestController
class IngredientController {
    // Stub for the red phase of #4; the implementation follows in a separate pass.
    @GetMapping("/api/ingredients")
    ResponseEntity<List<Ingredient>> search(@RequestParam(required = false) String search) {
        return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED).build();
    }
}
