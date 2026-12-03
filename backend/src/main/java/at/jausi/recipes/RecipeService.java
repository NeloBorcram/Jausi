package at.jausi.recipes;

import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.recipes.RecipeController.IngredientInput;
import at.jausi.recipes.RecipeController.IngredientResponse;
import at.jausi.recipes.RecipeController.RecipeInput;
import at.jausi.recipes.RecipeController.RecipeResponse;
import at.jausi.web.ApiError;
import at.jausi.web.ApiException;
import java.text.Collator;
import java.util.ArrayList;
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

/** Recipe use cases of one account: validation, persistence and the response with catalog names. */
@Service
class RecipeService {
    /** Alphabetical order for German names, independent of the database or server locale. */
    private static final Collator GERMAN = Collator.getInstance(Locale.GERMAN);

    static final int MAX_NAME = 100;
    static final int MAX_INSTRUCTIONS = 10_000;
    static final int MAX_QUANTITY = 50;
    static final int MAX_INGREDIENTS = 50;

    private final RecipeRepository recipes;
    private final IngredientCatalog catalog;

    RecipeService(RecipeRepository recipes, IngredientCatalog catalog) {
        this.recipes = recipes;
        this.catalog = catalog;
    }

    @Transactional(readOnly = true)
    List<RecipeResponse> list(long accountId) {
        List<Recipe> archive = recipes.findByAccountIdOrderByNormalizedNameAsc(accountId);
        Set<Long> ids = archive.stream().flatMap(recipe -> recipe.getIngredients().stream())
            .map(RecipeIngredient::getIngredientId).collect(Collectors.toSet());
        Map<Long, String> names = namesOf(ids);
        return archive.stream().map(recipe -> toResponse(recipe, names))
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
        fillIngredients(recipe, input);
        return save(recipe);
    }

    @Transactional
    RecipeResponse update(long accountId, long id, RecipeInput input) {
        Recipe recipe = find(accountId, id);
        validate(input);
        checkNameFree(accountId, input.name(), id);
        recipe.setName(input.name());
        recipe.setInstructions(input.instructions().strip());
        recipe.removeAllIngredients();
        fillIngredients(recipe, input);
        return save(recipe);
    }

    @Transactional
    void delete(long accountId, long id) {
        recipes.delete(find(accountId, id));
    }

    private Recipe find(long accountId, long id) {
        return recipes.findByIdAndAccountId(id, accountId)
            .orElseThrow(() -> ApiException.notFound("Recipe not found."));
    }

    private RecipeResponse save(Recipe recipe) {
        try {
            recipes.saveAndFlush(recipe);
        } catch (DataIntegrityViolationException exception) {
            // Safety net for concurrent requests: only the unique key (account_id, normalized_name) means a taken name.
            String cause = String.valueOf(exception.getMostSpecificCause().getMessage());
            if (cause.contains("recipe_account_name_uk")) {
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
        }
        if (input.instructions() == null || input.instructions().isBlank()) {
            problems.add(new ApiError.FieldReason("instructions", "REQUIRED"));
        } else if (input.instructions().length() > MAX_INSTRUCTIONS) {
            problems.add(new ApiError.FieldReason("instructions", "TOO_LONG"));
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
        if (!problems.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION", "Invalid input.", problems);
        }
    }

    private String ingredientProblem(List<IngredientInput> lines) {
        // Checked first, so that a huge list never reaches the catalog query.
        if (lines.size() > MAX_INGREDIENTS) {
            return "TOO_MANY";
        }
        Set<Long> ids = new HashSet<>();
        boolean tooLong = false;
        for (IngredientInput line : lines) {
            if (line == null || line.ingredientId() == null) {
                return "REQUIRED";
            }
            if (!ids.add(line.ingredientId())) {
                return "DUPLICATE";
            }
            tooLong |= line.quantity() != null && line.quantity().length() > MAX_QUANTITY;
        }
        if (tooLong) {
            return "TOO_LONG";
        }
        if (catalog.findAll(ids).size() != ids.size()) {
            return "NOT_IN_CATALOG";
        }
        return null;
    }

    private void checkNameFree(long accountId, String name, Long ownId) {
        String normalized = Recipe.normalize(name);
        boolean taken = ownId == null
            ? recipes.existsByAccountIdAndNormalizedName(accountId, normalized)
            : recipes.findByAccountIdOrderByNormalizedNameAsc(accountId).stream()
                .anyMatch(other -> !other.getId().equals(ownId) && other.getNormalizedName().equals(normalized));
        if (taken) {
            throw nameExists();
        }
    }

    private static ApiException nameExists() {
        return new ApiException(HttpStatus.CONFLICT, "CONFLICT", "A recipe with this name already exists.",
            List.of(new ApiError.FieldReason("name", "ALREADY_EXISTS")));
    }

    private static void fillIngredients(Recipe recipe, RecipeInput input) {
        for (IngredientInput line : input.ingredients()) {
            String quantity = line.quantity() == null || line.quantity().isBlank() ? null : line.quantity().strip();
            recipe.addIngredient(line.ingredientId(), quantity);
        }
    }

    private static Set<Long> idsOf(Recipe recipe) {
        return recipe.getIngredients().stream().map(RecipeIngredient::getIngredientId).collect(Collectors.toSet());
    }

    private Map<Long, String> namesOf(Set<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return catalog.findAll(ids).stream().collect(Collectors.toMap(Ingredient::getId, Ingredient::getName));
    }

    private static RecipeResponse toResponse(Recipe recipe, Map<Long, String> names) {
        List<IngredientResponse> lines = recipe.getIngredients().stream()
            .map(line -> new IngredientResponse(line.getIngredientId(), names.get(line.getIngredientId()),
                line.getQuantity()))
            .sorted(Comparator.comparing(IngredientResponse::name, GERMAN))
            .toList();
        return new RecipeResponse(recipe.getId(), recipe.getName(), lines, recipe.getInstructions());
    }
}
