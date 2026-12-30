package at.jausi.recipes;

import at.jausi.account.AccountWriteLock;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.recipes.RecipeController.IngredientInput;
import at.jausi.recipes.RecipeController.IngredientResponse;
import at.jausi.recipes.RecipeController.RecipeInput;
import at.jausi.recipes.RecipeController.RecipeResponse;
import at.jausi.web.ApiError;
import at.jausi.web.ApiException;
import at.jausi.web.Input;
import at.jausi.web.Language;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Recipe use cases of one account: validation, persistence and the response with catalog names. */
@Service
class RecipeService {
    /** Alphabetical order for German names, independent of the database or server locale. */
    private static final Collator GERMAN = Collator.getInstance(Locale.GERMAN);

    static final int MAX_NAME = 100;
    static final int MAX_INSTRUCTIONS = 10_000;
    static final int MAX_QUANTITY = 50;
    static final int MAX_INGREDIENTS = 50;
    static final int MAX_SERVINGS = 99;
    static final int MAX_MINUTES = 1440;

    private final RecipeRepository recipes;
    private final IngredientCatalog catalog;
    private final AccountWriteLock accountLock;
    private final JsonMapper json;

    RecipeService(
            RecipeRepository recipes,
            IngredientCatalog catalog,
            AccountWriteLock accountLock,
            JsonMapper json) {
        this.recipes = recipes;
        this.catalog = catalog;
        this.accountLock = accountLock;
        this.json = json;
    }

    @Transactional(readOnly = true)
    List<RecipeResponse> list(long accountId) {
        List<Recipe> archive = recipes.findByAccountId(accountId);
        Set<Long> ids =
                archive.stream()
                        .flatMap(recipe -> idsOf(recipe).stream())
                        .collect(Collectors.toSet());
        Map<Long, String> names = namesOf(ids);
        return archive.stream()
                .map(recipe -> toResponse(recipe, names))
                .sorted(Comparator.comparing(RecipeResponse::name, GERMAN))
                .toList();
    }

    @Transactional(readOnly = true)
    RecipeResponse show(long accountId, long id) {
        Recipe recipe = find(accountId, id);
        return toResponse(recipe, namesOf(idsOf(recipe)));
    }

    @Transactional
    RecipeResponse create(long accountId, RecipeInput input) {
        validate(input);
        checkNameFree(accountId, input.name(), null);
        Recipe recipe = new Recipe(accountId, input.name(), input.instructions().strip());
        recipe.setServings(number(input.servings()));
        recipe.setPreparationMinutes(number(input.preparationMinutes()));
        fillIngredients(recipe, input);
        applyCooking(recipe, input, true);
        return save(recipe);
    }

    @Transactional(readOnly = true)
    RecipeResponse showStarterCopy(long accountId, String starterKey) {
        Recipe recipe =
                recipes.findByAccountIdAndStarterKey(accountId, starterKey)
                        .orElseThrow(RecipeService::notFound);
        return toResponse(recipe, namesOf(idsOf(recipe)));
    }

    @Transactional
    RecipeResponse saveStarterCopy(long accountId, String starterKey, RecipeInput input) {
        // Serialize imports for one account, including simultaneous browser tabs.
        // The database also enforces a durable unique link; ordinary recipes have a null key.
        if (!accountLock.acquire(accountId)) throw notFound();
        var existing = recipes.findByAccountIdAndStarterKey(accountId, starterKey);
        if (existing.isPresent()) {
            Recipe recipe = existing.get();
            return toResponse(recipe, namesOf(idsOf(recipe)));
        }
        validate(input);
        // Keep a separately created recipe intact, even when it happens to have the same name.
        String base = input.name().strip();
        String name = base;
        int suffix = 2;
        while (recipes.existsByAccountIdAndNormalizedName(accountId, Recipe.normalize(name))) {
            if (suffix > 1000) throw nameExists();
            String number = " (" + suffix++ + ")";
            int end = Math.min(base.length(), MAX_NAME - number.length());
            if (end < base.length() && Character.isHighSurrogate(base.charAt(end - 1))) end--;
            name = base.substring(0, end).stripTrailing() + number;
        }
        Recipe recipe = new Recipe(accountId, name, input.instructions().strip());
        recipe.linkStarter(starterKey);
        recipe.setServings(number(input.servings()));
        recipe.setPreparationMinutes(number(input.preparationMinutes()));
        fillIngredients(recipe, input);
        applyCooking(recipe, input, true);
        return save(recipe);
    }

    @Transactional
    RecipeResponse update(long accountId, long id, RecipeInput input) {
        // Locked before anything is written, so that an overlapping delete cannot remove the row in
        // between.
        Recipe recipe =
                recipes.findForUpdateByIdAndAccountId(id, accountId)
                        .orElseThrow(RecipeService::notFound);
        validate(input);
        checkNameFree(accountId, input.name(), id);
        applyCooking(recipe, input, false);
        recipe.setName(input.name());
        recipe.setInstructions(input.instructions().strip());
        recipe.setServings(number(input.servings()));
        recipe.setPreparationMinutes(number(input.preparationMinutes()));
        recipe.removeAllIngredients();
        fillIngredients(recipe, input);
        return save(recipe);
    }

    @Transactional
    void delete(long accountId, long id) {
        if (recipes.deleteByIdAndAccountId(id, accountId) == 0) {
            throw notFound();
        }
    }

    private Recipe find(long accountId, long id) {
        return recipes.findByIdAndAccountId(id, accountId).orElseThrow(RecipeService::notFound);
    }

    private static ApiException notFound() {
        return ApiException.notFound("Recipe not found.");
    }

    private RecipeResponse save(Recipe recipe) {
        try {
            recipes.saveAndFlush(recipe);
        } catch (DataIntegrityViolationException exception) {
            // Safety net for concurrent requests: only the unique key (account_id, normalized_name)
            // means a taken name.
            if (Input.violatesConstraint(exception, "recipe_account_name_uk")) {
                throw nameExists();
            }
            throw exception;
        }
        return toResponse(recipe, namesOf(idsOf(recipe)));
    }

    /** Collects all violations so that the client can mark every faulty field at once. */
    private void validate(RecipeInput input) {
        List<ApiError.FieldReason> problems = new ArrayList<>();
        if (input.name() == null || input.name().isBlank()) {
            problems.add(new ApiError.FieldReason("name", "REQUIRED"));
        } else if (input.name().length() > MAX_NAME) {
            problems.add(new ApiError.FieldReason("name", "TOO_LONG"));
        } else if (Input.hasControlOrLineBreak(input.name())) {
            problems.add(new ApiError.FieldReason("name", "INVALID_CHARACTERS"));
        }
        if (input.instructions() == null || input.instructions().isBlank()) {
            problems.add(new ApiError.FieldReason("instructions", "REQUIRED"));
        } else if (input.instructions().length() > MAX_INSTRUCTIONS) {
            problems.add(new ApiError.FieldReason("instructions", "TOO_LONG"));
        } else if (Input.hasControlCharacters(input.instructions())) {
            problems.add(new ApiError.FieldReason("instructions", "INVALID_CHARACTERS"));
        }
        List<IngredientInput> lines = input.ingredients();
        if (lines == null || lines.isEmpty()) {
            problems.add(new ApiError.FieldReason("ingredients", "REQUIRED"));
        } else {
            String reason = ingredientProblem(lines);
            if (reason != null) {
                problems.add(new ApiError.FieldReason("ingredients", reason));
            }
        }
        if (!validNumber(input.servings(), MAX_SERVINGS)) {
            problems.add(new ApiError.FieldReason("servings", "OUT_OF_RANGE"));
        }
        if (!validNumber(input.preparationMinutes(), MAX_MINUTES)) {
            problems.add(new ApiError.FieldReason("preparationMinutes", "OUT_OF_RANGE"));
        }
        if (!problems.isEmpty()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "VALIDATION", "Invalid input.", problems);
        }
    }

    /** Missing and null are fine; anything else must be a whole number from 1 to max. */
    private static boolean validNumber(JsonNode value, int max) {
        if (value == null || value.isNull()) {
            return true;
        }
        return value.isIntegralNumber()
                && value.canConvertToInt()
                && value.intValue() >= 1
                && value.intValue() <= max;
    }

    private static Integer number(JsonNode value) {
        return value == null || value.isNull() ? null : value.intValue();
    }

    private String ingredientProblem(List<IngredientInput> lines) {
        // Checked first, so that a huge list never reaches the catalog query.
        if (lines.size() > MAX_INGREDIENTS) {
            return "TOO_MANY";
        }
        Set<Long> ids = new HashSet<>();
        boolean tooLong = false;
        boolean invalidCharacters = false;
        for (IngredientInput line : lines) {
            if (line == null || line.ingredientId() == null) {
                return "REQUIRED";
            }
            if (!ids.add(line.ingredientId())) {
                return "DUPLICATE";
            }
            tooLong |= line.quantity() != null && line.quantity().length() > MAX_QUANTITY;
            invalidCharacters |= Input.hasControlOrLineBreak(line.quantity());
        }
        if (tooLong) {
            return "TOO_LONG";
        }
        if (invalidCharacters) {
            return "INVALID_CHARACTERS";
        }
        if (catalog.findAll(ids).size() != ids.size()) {
            return "NOT_IN_CATALOG";
        }
        return null;
    }

    private void checkNameFree(long accountId, String name, Long ownId) {
        String normalized = Recipe.normalize(name);
        boolean taken =
                ownId == null
                        ? recipes.existsByAccountIdAndNormalizedName(accountId, normalized)
                        : recipes.existsByAccountIdAndNormalizedNameAndIdNot(
                                accountId, normalized, ownId);
        if (taken) {
            throw nameExists();
        }
    }

    private static ApiException nameExists() {
        return new ApiException(
                HttpStatus.CONFLICT,
                "CONFLICT",
                "A recipe with this name already exists.",
                List.of(new ApiError.FieldReason("name", "ALREADY_EXISTS")));
    }

    private static void fillIngredients(Recipe recipe, RecipeInput input) {
        for (IngredientInput line : input.ingredients()) {
            String quantity =
                    line.quantity() == null || line.quantity().isBlank()
                            ? null
                            : line.quantity().strip();
            recipe.addIngredient(line.ingredientId(), quantity);
        }
    }

    private Set<Long> idsOf(Recipe recipe) {
        Set<Long> ids =
                recipe.getIngredients().stream()
                        .map(RecipeIngredient::getIngredientId)
                        .collect(Collectors.toSet());
        var data = decodeCooking(recipe);
        if (data != null && data.variants() != null)
            data.variants()
                    .forEach(v -> v.ingredients().forEach(line -> ids.add(line.ingredientId())));
        return ids;
    }

    private Map<Long, String> namesOf(Set<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Language language = Language.current();
        return catalog.findAll(ids).stream()
                .collect(
                        Collectors.toMap(
                                Ingredient::getId, ingredient -> ingredient.getName(language)));
    }

    private RecipeImportFormat.Cooking decodeCooking(Recipe recipe) {
        if (recipe.getCookingJson() == null) return null;
        JsonNode envelope = json.readTree(recipe.getCookingJson());
        boolean current =
                RecipeImportService.hash(recipe.getInstructions().strip())
                        .equals(envelope.path("instructionsHash").asString());
        var data =
                RecipeImportFormat.parseCooking(
                        envelope.get("cooking"),
                        current ? stepCount(recipe.getInstructions()) : 100);
        if (data == null || current) return data;
        var retained = new RecipeImportFormat.Cooking(null, data.variants());
        return retained.empty() ? null : retained;
    }

    private static int stepCount(String text) {
        return (int) Arrays.stream(text.split("\\R")).filter(x -> !x.isBlank()).count();
    }

    private void applyCooking(Recipe recipe, RecipeInput input, boolean creating) {
        RecipeImportFormat.Cooking data;
        if (input.cooking() == null) {
            if (creating) return;
            data = decodeCooking(recipe);
            if (data == null || recipe.getInstructions().equals(input.instructions().strip()))
                return;
            data = new RecipeImportFormat.Cooking(null, data.variants());
        } else {
            data =
                    RecipeImportFormat.parseCooking(
                            input.cooking(), stepCount(input.instructions()));
        }
        if (data != null && data.variants() != null) {
            var variants = new ArrayList<RecipeImportFormat.Variant>();
            for (var variant : data.variants()) {
                var lines =
                        variant.ingredients().stream()
                                .map(line ->
                                        new IngredientInput(line.ingredientId(), line.quantity()))
                                .toList();
                String problem = ingredientProblem(lines);
                if (problem != null) throw ApiException.validation("ingredients", problem);
                Map<Long, String> names =
                        namesOf(
                                lines.stream()
                                        .map(IngredientInput::ingredientId)
                                        .collect(Collectors.toSet()));
                variants.add(
                        new RecipeImportFormat.Variant(
                                variant.kind(),
                                variant.ingredients().stream()
                                        .map(line ->
                                                new RecipeImportFormat.Line(
                                                        names.get(line.ingredientId()),
                                                        line.ingredientId(),
                                                        line.quantity()))
                                        .toList(),
                                variant.steps(),
                                variant.stepDetails(),
                                variant.servings(),
                                variant.preparationMinutes()));
            }
            data = new RecipeImportFormat.Cooking(data.stepDetails(), List.copyOf(variants));
        }
        String encoded = null;
        if (data != null && !data.empty()) {
            var envelope =
                    json.createObjectNode()
                            .put(
                                    "instructionsHash",
                                    RecipeImportService.hash(input.instructions().strip()));
            envelope.set("cooking", json.valueToTree(data));
            encoded = json.writeValueAsString(envelope);
        }
        if (encoded != null && encoded.length() > 90000)
            throw ApiException.validation("instructions", "TOO_LONG");
        recipe.setCookingJson(encoded);
    }

    private RecipeResponse toResponse(Recipe recipe, Map<Long, String> names) {
        List<IngredientResponse> lines =
                recipe.getIngredients().stream()
                        .map(line ->
                                new IngredientResponse(
                                        line.getIngredientId(),
                                        names.get(line.getIngredientId()),
                                        line.getQuantity()))
                        .sorted(
                                Comparator.comparing(
                                        IngredientResponse::name, Language.current().collator()))
                        .toList();
        var data = decodeCooking(recipe);
        if (data != null && data.variants() != null) {
            var localized =
                    data.variants().stream()
                            .map(v ->
                                    new RecipeImportFormat.Variant(
                                            v.kind(),
                                            v.ingredients().stream()
                                                    .map(line ->
                                                            new RecipeImportFormat.Line(
                                                                    names.getOrDefault(
                                                                            line.ingredientId(),
                                                                            line.name()),
                                                                    line.ingredientId(),
                                                                    line.quantity()))
                                                    .toList(),
                                            v.steps(),
                                            v.stepDetails(),
                                            v.servings(),
                                            v.preparationMinutes()))
                            .toList();
            data = new RecipeImportFormat.Cooking(data.stepDetails(), localized);
        }
        return new RecipeResponse(
                recipe.getId(),
                recipe.getName(),
                lines,
                recipe.getInstructions(),
                recipe.getServings(),
                recipe.getPreparationMinutes(),
                data);
    }
}
