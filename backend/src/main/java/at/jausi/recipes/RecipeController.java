package at.jausi.recipes;

import at.jausi.account.CurrentAccount;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/** Recipe archive (US-04, US-05, US-06, US-19) per api/openapi.yaml. */
@RestController
class RecipeController {
    private final RecipeService recipes;
    private final CurrentAccount currentAccount;

    RecipeController(RecipeService recipes, CurrentAccount currentAccount) {
        this.recipes = recipes;
        this.currentAccount = currentAccount;
    }

    @GetMapping("/api/recipes")
    List<RecipeResponse> list() {
        return recipes.list(currentAccount.id());
    }

    @PostMapping("/api/recipes")
    @ResponseStatus(HttpStatus.CREATED)
    RecipeResponse create(@RequestBody RecipeInput input) {
        return recipes.create(currentAccount.id(), input);
    }

    @GetMapping("/api/recipes/{id}")
    RecipeResponse show(@PathVariable long id) {
        return recipes.show(currentAccount.id(), id);
    }

    @PutMapping("/api/recipes/{id}")
    RecipeResponse update(@PathVariable long id, @RequestBody RecipeInput input) {
        return recipes.update(currentAccount.id(), id, input);
    }

    @DeleteMapping("/api/recipes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long id) {
        recipes.delete(currentAccount.id(), id);
    }

    /** Request body of POST/PUT; fields may be missing and are validated in the service. */
    record RecipeInput(
            String name,
            List<IngredientInput> ingredients,
            String instructions,
            JsonNode servings,
            JsonNode preparationMinutes,
            JsonNode cooking) {
        RecipeInput(
                String name,
                List<IngredientInput> ingredients,
                String instructions,
                JsonNode servings,
                JsonNode preparationMinutes) {
            this(name, ingredients, instructions, servings, preparationMinutes, null);
        }
    }

    record IngredientInput(Long ingredientId, String quantity) {}

    record RecipeResponse(
            long id,
            String name,
            List<IngredientResponse> ingredients,
            String instructions,
            Integer servings,
            Integer preparationMinutes,
            @JsonInclude(JsonInclude.Include.NON_NULL) RecipeImportFormat.Cooking cooking) {
        RecipeResponse(
                long id,
                String name,
                List<IngredientResponse> ingredients,
                String instructions,
                Integer servings,
                Integer preparationMinutes) {
            this(id, name, ingredients, instructions, servings, preparationMinutes, null);
        }
    }

    record IngredientResponse(long ingredientId, String name, String quantity) {}
}
