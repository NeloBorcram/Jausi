package at.jausi.recipes;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Recipe archive (US-04, US-05, US-06, US-19). Stub: not implemented yet. */
@RestController
class RecipeController {
    @GetMapping("/api/recipes")
    List<Map<String, Object>> list() {
        throw new UnsupportedOperationException("US-05");
    }

    @PostMapping("/api/recipes")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> create(@RequestBody Map<String, Object> input) {
        throw new UnsupportedOperationException("US-04");
    }

    @GetMapping("/api/recipes/{id}")
    Map<String, Object> show(@PathVariable long id) {
        throw new UnsupportedOperationException("US-05");
    }

    @PutMapping("/api/recipes/{id}")
    Map<String, Object> update(@PathVariable long id, @RequestBody Map<String, Object> input) {
        throw new UnsupportedOperationException("US-06");
    }

    @DeleteMapping("/api/recipes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id) {
        throw new UnsupportedOperationException("US-19");
    }
}
