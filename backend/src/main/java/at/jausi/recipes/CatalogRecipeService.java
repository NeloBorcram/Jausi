package at.jausi.recipes;

import at.jausi.account.RecipeIntegrationAccess;
import at.jausi.recipes.RecipeImportFormat.Document;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
class CatalogRecipeService {
    record Translations(Document de, Document en) {}

    record Draft(UUID id, long revision, String state, Translations recipe) {}

    record Published(UUID id, Document recipe) {}

    private final CatalogRecipeDraftRepository drafts;
    private final RecipeImportService imports;
    private final RecipeService recipes;
    private final RecipeIntegrationAccess access;
    private final Clock clock;
    private final JsonMapper json;

    CatalogRecipeService(
            CatalogRecipeDraftRepository drafts,
            RecipeImportService imports,
            RecipeService recipes,
            RecipeIntegrationAccess access,
            Clock clock,
            JsonMapper json) {
        this.drafts = drafts;
        this.imports = imports;
        this.recipes = recipes;
        this.access = access;
        this.clock = clock;
        this.json = json;
    }

    @Transactional(readOnly = true)
    List<Draft> list(long actor) {
        requireEditor(actor);
        return drafts.findTop100ByOrderById().stream().map(this::response).toList();
    }

    @Transactional
    Draft create(long actor, JsonNode input, boolean external) {
        if (!external) requireEditor(actor);
        else requireEnabled(); // The external controller checks a live PROPOSE grant first.
        Translations translations = parse(input);
        return response(
                drafts.saveAndFlush(
                        new CatalogRecipeDraft(
                                actor, encode(translations.de()), encode(translations.en()))));
    }

    @Transactional
    Draft edit(long actor, UUID id, JsonNode input) {
        requireEditor(actor);
        RecipeImportFormat.fields(input, "revision", "recipe");
        var translations = parse(input.get("recipe"));
        CatalogRecipeDraft draft = locked(id);
        draft.edit(
                encode(translations.de()),
                encode(translations.en()),
                revision(input.get("revision")));
        return response(drafts.saveAndFlush(draft));
    }

    @Transactional
    Draft transition(long actor, UUID id, JsonNode input) {
        requireEditor(actor);
        RecipeImportFormat.fields(input, "revision", "action");
        String action = RecipeImportFormat.text(input.get("action"), "other", 10, true, true);
        CatalogRecipeDraft draft = locked(id);
        draft.checkRevision(revision(input.get("revision")));
        switch (action) {
            case "REVIEW" -> {
                requireComplete(draft);
                draft.review(actor, clock.instant());
            }
            case "RETURN" -> draft.returnToDraft();
            case "PUBLISH" -> {
                requirePublisher(actor);
                requireComplete(draft);
                draft.publish(actor, clock.instant());
            }
            case "ARCHIVE" -> {
                requirePublisher(actor);
                draft.archive(actor, clock.instant());
            }
            default -> throw RecipeImportFormat.invalid("other");
        }
        return response(drafts.saveAndFlush(draft));
    }

    @Transactional(readOnly = true)
    List<Published> published() {
        requireEnabled();
        return drafts.findTop100ByStateOrderById("PUBLISHED").stream()
                .map(draft -> new Published(draft.id(), localized(draft)))
                .toList();
    }

    @Transactional
    RecipeController.RecipeResponse copy(long owner, UUID id) {
        requireEnabled();
        CatalogRecipeDraft draft =
                drafts.findByIdAndState(id, "PUBLISHED")
                        .orElseThrow(CatalogRecipeService::notFound);
        return recipes.saveStarterCopy(owner, "editorial-" + id, imports.toInput(localized(draft)));
    }

    private Document localized(CatalogRecipeDraft draft) {
        return decode(Language.current() == Language.EN ? draft.en() : draft.de());
    }

    private Translations parse(JsonNode input) {
        RecipeImportFormat.fields(input, "de", "en");
        Document de = languageDocument(input.get("de"), "de");
        Document en = languageDocument(input.get("en"), "en");
        if (de == null && en == null) throw RecipeImportFormat.invalid("other");
        return new Translations(de, en);
    }

    private Document languageDocument(JsonNode input, String language) {
        if (input == null || input.isNull()) return null;
        Document parsed = RecipeImportFormat.parse(input);
        if (!language.equals(parsed.language())) throw RecipeImportFormat.invalid("language");
        return imports.resolve(parsed).recipe();
    }

    private void requireComplete(CatalogRecipeDraft draft) {
        Document de = decode(draft.de());
        Document en = decode(draft.en());
        if (de == null || en == null) throw ApiException.validation("other", "REQUIRED");
        var german = imports.resolve(de);
        var english = imports.resolve(en);
        if (!german.ready() || !english.ready())
            throw ApiException.validation("ingredients", "NOT_IN_CATALOG");
        var deIds =
                german.recipe().ingredients().stream()
                        .map(RecipeImportFormat.Line::ingredientId)
                        .collect(Collectors.toSet());
        var enIds =
                english.recipe().ingredients().stream()
                        .map(RecipeImportFormat.Line::ingredientId)
                        .collect(Collectors.toSet());
        if (!deIds.equals(enIds)
                || !java.util.Objects.equals(de.servings(), en.servings())
                || !java.util.Objects.equals(de.preparationMinutes(), en.preparationMinutes())
                || !new HashSet<>(de.diet()).equals(new HashSet<>(en.diet()))
                || !variantIdentity(german.recipe()).equals(variantIdentity(english.recipe())))
            throw RecipeImportFormat.invalid("other");
        // Require all ingredient IDs to resolve before review or publication.
        if (draft.state().equals("DRAFT")) {
            // Complete drafts must have been explicitly mapped. No state transition silently
            // changes them.
            if (de.ingredients().stream().anyMatch(line -> line.ingredientId() == null)
                    || en.ingredients().stream().anyMatch(line -> line.ingredientId() == null)
                    || missingVariantIds(de)
                    || missingVariantIds(en))
                throw ApiException.validation("ingredients", "NOT_IN_CATALOG");
        }
    }

    private record VariantIdentity(
            Set<Long> ingredientIds, Integer servings, Integer preparationMinutes) {}

    private static Map<String, VariantIdentity> variantIdentity(Document document) {
        if (document.variants() == null) return Map.of();
        return document.variants().stream()
                .collect(
                        Collectors.toMap(
                                RecipeImportFormat.Variant::kind,
                                variant ->
                                        new VariantIdentity(
                                                variant.ingredients().stream()
                                                        .map(RecipeImportFormat.Line::ingredientId)
                                                        .collect(Collectors.toSet()),
                                                variant.servings(),
                                                variant.preparationMinutes())));
    }

    private static boolean missingVariantIds(Document document) {
        return document.variants() != null
                && document.variants().stream()
                        .flatMap(v -> v.ingredients().stream())
                        .anyMatch(line -> line.ingredientId() == null);
    }

    private Draft response(CatalogRecipeDraft draft) {
        return new Draft(
                draft.id(),
                draft.revision(),
                draft.state(),
                new Translations(decode(draft.de()), decode(draft.en())));
    }

    private String encode(Document document) {
        return document == null ? null : json.writeValueAsString(document);
    }

    private Document decode(String data) {
        return data == null ? null : RecipeImportFormat.parse(json.readTree(data));
    }

    private CatalogRecipeDraft locked(UUID id) {
        return drafts.locked(id).orElseThrow(CatalogRecipeService::notFound);
    }

    private static long revision(JsonNode node) {
        if (node == null
                || !node.isIntegralNumber()
                || !node.canConvertToLong()
                || node.longValue() < 0) throw RecipeImportFormat.invalid("other");
        return node.longValue();
    }

    private void requireEnabled() {
        if (!access.catalogEnabled()) throw notFound();
    }

    private void requireEditor(long actor) {
        requireEnabled();
        if (!access.canEditCatalog(actor)) throw forbidden();
    }

    private void requirePublisher(long actor) {
        if (!access.canPublishCatalog(actor)) throw forbidden();
    }

    private static ApiException notFound() {
        return ApiException.notFound("Editorial catalog unavailable.");
    }

    private static ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }
}
