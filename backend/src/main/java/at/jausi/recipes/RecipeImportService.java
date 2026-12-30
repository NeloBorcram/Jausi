package at.jausi.recipes;

import at.jausi.account.AccountWriteLock;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.recipes.RecipeController.IngredientInput;
import at.jausi.recipes.RecipeController.RecipeInput;
import at.jausi.recipes.RecipeController.RecipeResponse;
import at.jausi.recipes.RecipeImportFormat.Document;
import at.jausi.recipes.RecipeImportFormat.Line;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
class RecipeImportService {
    record Candidate(long id, String name) {}

    record Mapping(String status, List<Candidate> candidates) {}

    record VariantMappings(String kind, List<Mapping> mappings) {}

    record Preview(
            Document recipe,
            boolean ready,
            List<Mapping> mappings,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<VariantMappings> variantMappings) {}

    private record Resolved(List<Line> lines, List<Mapping> mappings) {
        boolean ready() {
            return mappings.stream().allMatch(m -> m.status().equals("RESOLVED"));
        }
    }

    private final IngredientCatalog catalog;
    private final RecipeService recipes;
    private final RecipeImportReceiptRepository receipts;
    private final AccountWriteLock lock;
    private final JsonMapper json;

    RecipeImportService(
            IngredientCatalog catalog,
            RecipeService recipes,
            RecipeImportReceiptRepository receipts,
            AccountWriteLock lock,
            JsonMapper json) {
        this.catalog = catalog;
        this.recipes = recipes;
        this.receipts = receipts;
        this.lock = lock;
        this.json = json;
    }

    @Transactional(readOnly = true)
    Preview preview(JsonNode raw) {
        return resolve(RecipeImportFormat.parse(raw));
    }

    Preview resolve(Document input) {
        Language language = input.catalogLanguage();
        Resolved base = resolveLines(input.ingredients(), language);
        List<RecipeImportFormat.Variant> variants = null;
        List<VariantMappings> mappings = null;
        boolean ready = base.ready();
        if (input.variants() != null) {
            variants = new ArrayList<>();
            mappings = new ArrayList<>();
            for (var variant : input.variants()) {
                Resolved resolved = resolveLines(variant.ingredients(), language);
                variants.add(
                        new RecipeImportFormat.Variant(
                                variant.kind(),
                                resolved.lines(),
                                variant.steps(),
                                variant.stepDetails(),
                                variant.servings(),
                                variant.preparationMinutes()));
                mappings.add(new VariantMappings(variant.kind(), resolved.mappings()));
                ready &= resolved.ready();
            }
            variants = List.copyOf(variants);
            mappings = List.copyOf(mappings);
        }
        return new Preview(
                input.withResolved(base.lines(), variants), ready, base.mappings(), mappings);
    }

    private Resolved resolveLines(List<Line> ingredients, Language language) {
        Set<Long> chosen = new HashSet<>();
        List<Line> lines = new ArrayList<>();
        List<Mapping> mappings = new ArrayList<>();
        for (Line line : ingredients) {
            List<Ingredient> exact =
                    line.ingredientId() == null
                            ? catalog.exact(line.name(), language)
                            : catalog.findAll(List.of(line.ingredientId()));
            Ingredient selected = exact.size() == 1 ? exact.getFirst() : null;
            List<Ingredient> candidates =
                    exact.isEmpty()
                            ? catalog.suggest(line.name(), language).stream().limit(8).toList()
                            : exact.stream().limit(8).toList();
            String status =
                    selected == null
                            ? (exact.isEmpty() ? "UNRESOLVED" : "AMBIGUOUS")
                            : chosen.add(selected.getId()) ? "RESOLVED" : "DUPLICATE";
            lines.add(
                    new Line(
                            line.name(),
                            selected == null ? null : selected.getId(),
                            line.quantity()));
            mappings.add(
                    new Mapping(
                            status,
                            candidates.stream()
                                    .map(i -> new Candidate(i.getId(), i.getName(language)))
                                    .toList()));
        }
        return new Resolved(List.copyOf(lines), List.copyOf(mappings));
    }

    @Transactional
    RecipeResponse confirm(long accountId, JsonNode raw) {
        RecipeImportFormat.fields(raw, "requestId", "recipe");
        String id = RecipeImportFormat.text(raw.get("requestId"), "other", 36, true, true);
        UUID requestId;
        try {
            requestId = UUID.fromString(id);
            if (!requestId.toString().equals(id)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException ex) {
            throw RecipeImportFormat.invalid("other");
        }
        Document document = RecipeImportFormat.parse(raw.get("recipe"));
        String hash = hash(json.writeValueAsString(document));
        if (!lock.acquire(accountId)) throw ApiException.notFound("Account unavailable.");
        var previous = receipts.findByAccountIdAndRequestId(accountId, requestId);
        if (previous.isPresent()) {
            RecipeImportReceipt receipt = previous.get();
            if (!receipt.payloadHash().equals(hash) || receipt.recipeId() == null)
                throw ApiException.conflict("Import request already used.");
            return recipes.show(accountId, receipt.recipeId());
        }
        Preview preview = resolve(document);
        if (!preview.ready()) throw ApiException.validation("ingredients", "NOT_IN_CATALOG");
        RecipeResponse saved = recipes.create(accountId, toInput(preview.recipe()));
        receipts.saveAndFlush(new RecipeImportReceipt(accountId, requestId, hash, saved.id()));
        return saved;
    }

    RecipeInput toInput(Document document) {
        return new RecipeInput(
                document.name(),
                document.ingredients().stream()
                        .map(line -> new IngredientInput(line.ingredientId(), line.quantity()))
                        .toList(),
                String.join("\n", document.steps()),
                document.servings() == null ? null : json.valueToTree(document.servings()),
                document.preparationMinutes() == null
                        ? null
                        : json.valueToTree(document.preparationMinutes()),
                document.cooking() == null ? null : json.valueToTree(document.cooking()));
    }

    @Transactional(readOnly = true)
    Document export(long accountId, long id) {
        RecipeResponse recipe = recipes.show(accountId, id);
        List<String> steps =
                Arrays.stream(recipe.instructions().split("\\R"))
                        .map(String::strip)
                        .filter(step -> !step.isBlank())
                        .toList();
        if (steps.isEmpty() || steps.size() > 100) steps = List.of(recipe.instructions());
        var cooking = recipe.cooking();
        return new Document(
                cooking == null ? "1.0" : "1.1",
                recipe.name(),
                Language.current().tag(),
                recipe.servings(),
                recipe.preparationMinutes(),
                List.of(),
                recipe.ingredients().stream()
                        .map(i -> new Line(i.name(), i.ingredientId(), i.quantity()))
                        .toList(),
                steps,
                cooking == null ? null : cooking.stepDetails(),
                cooking == null ? null : cooking.variants());
    }

    static String hash(String payload) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
