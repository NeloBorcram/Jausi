package at.jausi.account;

import at.jausi.web.ApiException;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class AccountPreferencesController {
    private static final Set<String> DIETS = Set.of("FLEXIBLE", "VEGETARIAN", "VEGAN");
    private static final Set<String> SKILLS = Set.of("BEGINNER", "INTERMEDIATE", "EXPERIENCED");
    private static final Set<String> EFFORTS = Set.of("SIMPLE", "STANDARD", "PROJECT");
    private static final Set<String> CUISINES =
            Set.of(
                    "AUSTRIAN",
                    "MEDITERRANEAN",
                    "ASIAN",
                    "LATIN_AMERICAN",
                    "MIDDLE_EASTERN",
                    "OTHER");
    private static final Set<String> BUDGETS = Set.of("ECONOMICAL", "BALANCED", "FLEXIBLE");
    private static final Set<String> DISLIKES =
            Set.of("MUSHROOMS", "OLIVES", "ONION", "GARLIC", "CILANTRO", "CHILI");
    private static final Set<String> EQUIPMENT =
            Set.of("OVEN", "STOVETOP", "MICROWAVE", "AIR_FRYER", "BLENDER", "PRESSURE_COOKER");
    private static final Set<String> CATEGORIES =
            Set.of("BREAKFAST", "LUNCH", "DINNER", "SNACK", "DESSERT", "MEAL_PREP");
    private static final Set<String> FIELDS =
            Set.of(
                    "diet",
                    "preferredCookingMinutes",
                    "preferredCookingMinutesMin",
                    "preferredCookingMinutesMax",
                    "preferredServings",
                    "cookingSkill",
                    "preferredEffort",
                    "preferredCuisine",
                    "preferredBudget",
                    "householdSize",
                    "dislikedIngredients",
                    "availableEquipment",
                    "preferredCategories");
    private final CurrentAccount currentAccount;
    private final AccountPreferencesService preferences;
    private final boolean enabled;

    AccountPreferencesController(
            CurrentAccount currentAccount,
            AccountPreferencesService preferences,
            @Value("#{${jausi.experience.full:false} or ${jausi.profile.enabled:false}}")
                    boolean enabled) {
        this.currentAccount = currentAccount;
        this.preferences = preferences;
        this.enabled = enabled;
    }

    @GetMapping("/api/account/preferences")
    ResponseEntity<Preferences> read() {
        long id = currentAccount.id();
        return noStore(enabled ? preferences.read(id) : Preferences.empty(false));
    }

    @PutMapping("/api/account/preferences")
    ResponseEntity<Preferences> replace(@RequestBody JsonNode body) {
        long id = currentAccount.id();
        if (!enabled) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Profile disabled.", List.of());
        }
        if (body == null
                || !body.isObject()
                || body.size() != FIELDS.stream().filter(body::has).count()
                || !body.has("diet")
                || !body.has("preferredCookingMinutes")
                || !body.has("preferredServings")) {
            throw ApiException.validation("other", "INVALID");
        }
        Integer minutes =
                bounded(body.get("preferredCookingMinutes"), "preferredCookingMinutes", 240);
        Integer minimum =
                bounded(body.get("preferredCookingMinutesMin"), "preferredCookingMinutesMin", 240);
        Integer maximum =
                bounded(body.get("preferredCookingMinutesMax"), "preferredCookingMinutesMax", 240);
        if (body.has("preferredCookingMinutesMin") != body.has("preferredCookingMinutesMax")
                || (minimum == null) != (maximum == null)
                || (minimum != null && minimum > maximum)
                || (body.has("preferredCookingMinutesMax") && !Objects.equals(minutes, maximum))) {
            throw ApiException.validation("preferredCookingMinutesMax", "INVALID");
        }
        Preferences values =
                new Preferences(
                        true,
                        choice(body.get("diet"), "diet", DIETS),
                        minutes,
                        minimum,
                        maximum,
                        bounded(body.get("preferredServings"), "preferredServings", 12),
                        choice(body.get("cookingSkill"), "cookingSkill", SKILLS),
                        choice(body.get("preferredEffort"), "preferredEffort", EFFORTS),
                        choice(body.get("preferredCuisine"), "preferredCuisine", CUISINES),
                        choice(body.get("preferredBudget"), "preferredBudget", BUDGETS),
                        bounded(body.get("householdSize"), "householdSize", 20),
                        choices(body.get("dislikedIngredients"), "dislikedIngredients", DISLIKES),
                        choices(body.get("availableEquipment"), "availableEquipment", EQUIPMENT),
                        choices(
                                body.get("preferredCategories"),
                                "preferredCategories",
                                CATEGORIES));
        return noStore(preferences.replace(id, values, body));
    }

    private static List<String> choices(JsonNode node, String field, Set<String> allowed) {
        if (node == null || node.isNull()) return null;
        if (!node.isArray() || node.size() > allowed.size()) {
            throw ApiException.validation(field, "INVALID");
        }
        TreeSet<String> unique = new TreeSet<>();
        for (int i = 0; i < node.size(); i++) {
            String code = choice(node.get(i), field, allowed);
            if (code == null || !unique.add(code)) {
                throw ApiException.validation(field, "INVALID");
            }
        }
        return unique.isEmpty() ? null : List.copyOf(unique);
    }

    private static String choice(JsonNode node, String field, Set<String> allowed) {
        if (node == null || node.isNull()) return null;
        if (!node.isString() || !allowed.contains(node.asString())) {
            throw ApiException.validation(field, "INVALID");
        }
        return node.asString();
    }

    private static Integer bounded(JsonNode node, String field, int maximum) {
        if (node == null || node.isNull()) return null;
        if (!node.isIntegralNumber()
                || !node.canConvertToInt()
                || node.intValue() < 1
                || node.intValue() > maximum) {
            throw ApiException.validation(field, "OUT_OF_RANGE");
        }
        return node.intValue();
    }

    private static ResponseEntity<Preferences> noStore(Preferences value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }

    record Preferences(
            boolean enabled,
            String diet,
            Integer preferredCookingMinutes,
            Integer preferredCookingMinutesMin,
            Integer preferredCookingMinutesMax,
            Integer preferredServings,
            String cookingSkill,
            String preferredEffort,
            String preferredCuisine,
            String preferredBudget,
            Integer householdSize,
            List<String> dislikedIngredients,
            List<String> availableEquipment,
            List<String> preferredCategories) {
        static Preferences empty(boolean enabled) {
            return new Preferences(
                    enabled,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null);
        }

        boolean isEmpty() {
            return diet == null
                    && preferredCookingMinutes == null
                    && preferredCookingMinutesMin == null
                    && preferredCookingMinutesMax == null
                    && preferredServings == null
                    && cookingSkill == null
                    && preferredEffort == null
                    && preferredCuisine == null
                    && preferredBudget == null
                    && householdSize == null
                    && dislikedIngredients == null
                    && availableEquipment == null
                    && preferredCategories == null;
        }

        Preferences preserveMissing(Preferences previous, JsonNode body) {
            // Previous clients know only the legacy value. Retain the full range when
            // unrelated fields changed; an intentional legacy time edit becomes exact.
            Integer minimum = preferredCookingMinutesMin;
            Integer maximum = preferredCookingMinutesMax;
            if (!body.has("preferredCookingMinutesMin")) {
                if (Objects.equals(preferredCookingMinutes, previous.preferredCookingMinutes())) {
                    minimum = previous.preferredCookingMinutesMin();
                    maximum = previous.preferredCookingMinutesMax();
                } else {
                    minimum = preferredCookingMinutes;
                    maximum = preferredCookingMinutes;
                }
            }
            return new Preferences(
                    true,
                    diet,
                    preferredCookingMinutes,
                    minimum,
                    maximum,
                    preferredServings,
                    body.has("cookingSkill") ? cookingSkill : previous.cookingSkill(),
                    body.has("preferredEffort") ? preferredEffort : previous.preferredEffort(),
                    body.has("preferredCuisine") ? preferredCuisine : previous.preferredCuisine(),
                    body.has("preferredBudget") ? preferredBudget : previous.preferredBudget(),
                    body.has("householdSize") ? householdSize : previous.householdSize(),
                    body.has("dislikedIngredients")
                            ? dislikedIngredients
                            : previous.dislikedIngredients(),
                    body.has("availableEquipment")
                            ? availableEquipment
                            : previous.availableEquipment(),
                    body.has("preferredCategories")
                            ? preferredCategories
                            : previous.preferredCategories());
        }
    }
}
