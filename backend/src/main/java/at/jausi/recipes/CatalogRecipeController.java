package at.jausi.recipes;

import at.jausi.account.CurrentAccount;
import at.jausi.account.RecipeIntegrationAccess;
import at.jausi.feature.StarterCatalogAccess;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class CatalogRecipeController {
    private final CurrentAccount current;
    private final RecipeIntegrationAccess external;
    private final StarterCatalogAccess starter;
    private final CatalogRecipeService catalog;

    CatalogRecipeController(
            CurrentAccount current,
            RecipeIntegrationAccess external,
            StarterCatalogAccess starter,
            CatalogRecipeService catalog) {
        this.current = current;
        this.external = external;
        this.starter = starter;
        this.catalog = catalog;
    }

    @GetMapping("/api/v1/catalog/drafts")
    ResponseEntity<List<CatalogRecipeService.Draft>> drafts() {
        return RecipeImportController.noStore(catalog.list(current.id()));
    }

    @PostMapping("/api/v1/catalog/drafts")
    ResponseEntity<CatalogRecipeService.Draft> create(@RequestBody JsonNode input) {
        return RecipeImportController.noStore(catalog.create(current.id(), input, false));
    }

    @PutMapping("/api/v1/catalog/drafts/{id}")
    ResponseEntity<CatalogRecipeService.Draft> edit(
            @PathVariable UUID id, @RequestBody JsonNode input) {
        return RecipeImportController.noStore(catalog.edit(current.id(), id, input));
    }

    @PostMapping("/api/v1/catalog/drafts/{id}/transition")
    ResponseEntity<CatalogRecipeService.Draft> transition(
            @PathVariable UUID id, @RequestBody JsonNode input) {
        return RecipeImportController.noStore(catalog.transition(current.id(), id, input));
    }

    @GetMapping("/api/v1/catalog/recipes")
    ResponseEntity<List<CatalogRecipeService.Published>> published() {
        starter.requireEnabled();
        return RecipeImportController.noStore(catalog.published());
    }

    @PostMapping("/api/v1/catalog/recipes/{id}/copy")
    ResponseEntity<RecipeController.RecipeResponse> copy(@PathVariable UUID id) {
        return RecipeImportController.noStore(catalog.copy(starter.requireEnabled(), id));
    }

    @PostMapping("/api/v1/external/catalog/drafts")
    ResponseEntity<CatalogRecipeService.Draft> externalProposal(
            @RequestHeader(value = "Authorization", required = false) String header,
            @RequestBody JsonNode input) {
        return RecipeImportController.noStore(
                catalog.create(
                        external.authenticate(header).require(RecipeIntegrationAccess.PROPOSE),
                        input,
                        true));
    }
}
