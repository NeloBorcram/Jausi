package at.jausi.recipes;

import at.jausi.account.RecipeIntegrationAccess;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class ExternalRecipeController {
    private final RecipeIntegrationAccess access;
    private final IngredientCatalog catalog;
    private final RecipeService recipes;
    private final RecipeImportService imports;

    ExternalRecipeController(
            RecipeIntegrationAccess access,
            IngredientCatalog catalog,
            RecipeService recipes,
            RecipeImportService imports) {
        this.access = access;
        this.catalog = catalog;
        this.recipes = recipes;
        this.imports = imports;
    }

    @GetMapping("/api/v1/external/ingredients")
    ResponseEntity<List<RecipeImportService.Candidate>> ingredients(
            @RequestHeader(value = "Authorization", required = false) String header,
            @RequestParam(required = false) String search) {
        access.authenticate(header).require(RecipeIntegrationAccess.INGREDIENTS);
        if (search != null && search.length() > 100)
            throw ApiException.validation("ingredients", "TOO_LONG");
        Language language = Language.current();
        return RecipeImportController.noStore(
                catalog.suggest(search, language).stream()
                        .limit(50)
                        .map(i -> new RecipeImportService.Candidate(i.getId(), i.getName(language)))
                        .toList());
    }

    @GetMapping("/api/v1/external/recipes")
    ResponseEntity<List<RecipeController.RecipeResponse>> recipes(
            @RequestHeader(value = "Authorization", required = false) String header) {
        return RecipeImportController.noStore(
                recipes.list(access.authenticate(header).require(RecipeIntegrationAccess.READ)));
    }

    @PostMapping("/api/v1/external/recipe-imports/preview")
    ResponseEntity<RecipeImportService.Preview> preview(
            @RequestHeader(value = "Authorization", required = false) String header,
            @RequestBody JsonNode document) {
        access.authenticate(header).require(RecipeIntegrationAccess.WRITE);
        return RecipeImportController.noStore(imports.preview(document));
    }

    @PostMapping("/api/v1/external/recipe-imports")
    ResponseEntity<RecipeController.RecipeResponse> confirm(
            @RequestHeader(value = "Authorization", required = false) String header,
            @RequestBody JsonNode confirmation) {
        return RecipeImportController.noStore(
                imports.confirm(
                        access.authenticate(header).require(RecipeIntegrationAccess.WRITE),
                        confirmation));
    }
}
