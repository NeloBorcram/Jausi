package at.jausi.pantry;

import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Pantry of the current account (US-01 to US-03, /api/pantry per api/openapi.yaml). Stub: red phase. */
@RestController
@RequestMapping("/api/pantry")
class PantryController {
    @GetMapping
    List<Map<String, Object>> list() {
        throw new UnsupportedOperationException("US-02 not implemented");
    }

    @PutMapping("/{ingredientId}")
    Map<String, Object> add(@PathVariable long ingredientId) {
        throw new UnsupportedOperationException("US-01 not implemented");
    }

    @DeleteMapping("/{ingredientId}")
    ResponseEntity<Void> remove(@PathVariable long ingredientId) {
        throw new UnsupportedOperationException("US-03 not implemented");
    }
}
