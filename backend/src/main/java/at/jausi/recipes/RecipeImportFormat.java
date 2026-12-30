package at.jausi.recipes;

import at.jausi.web.ApiException;
import at.jausi.web.Input;
import at.jausi.web.Language;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/**
 * Strict portable input. Unlike ordinary Jackson binding, no string-to-number coercion is allowed.
 */
final class RecipeImportFormat {
    private RecipeImportFormat() {}

    record Line(String name, Long ingredientId, String quantity) {}

    record StepDetail(
            int stepIndex,
            @JsonInclude(JsonInclude.Include.NON_NULL) String details,
            @JsonInclude(JsonInclude.Include.NON_NULL) String beginner,
            @JsonInclude(JsonInclude.Include.NON_NULL) String readyWhen,
            @JsonInclude(JsonInclude.Include.NON_NULL) String commonMistakes,
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer durationMinutes,
            @JsonInclude(JsonInclude.Include.NON_NULL) String heat) {}

    record Variant(
            String kind,
            List<Line> ingredients,
            List<String> steps,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<StepDetail> stepDetails,
            Integer servings,
            Integer preparationMinutes) {}

    record Cooking(
            @JsonInclude(JsonInclude.Include.NON_NULL) List<StepDetail> stepDetails,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<Variant> variants) {
        boolean empty() {
            return (stepDetails == null || stepDetails.isEmpty())
                    && (variants == null || variants.isEmpty());
        }
    }

    record Document(
            String schemaVersion,
            String name,
            String language,
            Integer servings,
            Integer preparationMinutes,
            List<String> diet,
            List<Line> ingredients,
            List<String> steps,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<StepDetail> stepDetails,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<Variant> variants) {
        Document(
                String schemaVersion,
                String name,
                String language,
                Integer servings,
                Integer preparationMinutes,
                List<String> diet,
                List<Line> ingredients,
                List<String> steps) {
            this(
                    schemaVersion,
                    name,
                    language,
                    servings,
                    preparationMinutes,
                    diet,
                    ingredients,
                    steps,
                    null,
                    null);
        }

        Language catalogLanguage() {
            return "en".equals(language) ? Language.EN : Language.DE;
        }

        Document withIngredients(List<Line> lines) {
            return new Document(
                    schemaVersion,
                    name,
                    language,
                    servings,
                    preparationMinutes,
                    diet,
                    List.copyOf(lines),
                    steps,
                    stepDetails,
                    variants);
        }

        Document withResolved(List<Line> lines, List<Variant> alternatives) {
            return new Document(
                    schemaVersion,
                    name,
                    language,
                    servings,
                    preparationMinutes,
                    diet,
                    List.copyOf(lines),
                    steps,
                    stepDetails,
                    alternatives);
        }

        Cooking cooking() {
            Cooking data = new Cooking(stepDetails, variants);
            return data.empty() ? null : data;
        }
    }

    static Document parse(JsonNode value) {
        String version =
                text(
                        value == null ? null : value.get("schemaVersion"),
                        "schemaVersion",
                        3,
                        true,
                        true);
        boolean extended = "1.1".equals(version);
        if (!extended && !"1.0".equals(version)) throw invalid("schemaVersion");
        if (extended)
            fields(
                    value,
                    "schemaVersion",
                    "name",
                    "language",
                    "servings",
                    "preparationMinutes",
                    "diet",
                    "ingredients",
                    "steps",
                    "stepDetails",
                    "variants");
        else
            fields(
                    value,
                    "schemaVersion",
                    "name",
                    "language",
                    "servings",
                    "preparationMinutes",
                    "diet",
                    "ingredients",
                    "steps");
        String language = text(value.get("language"), "language", 2, true, true);
        if (!Set.of("de", "en").contains(language)) throw invalid("language");
        String name = text(value.get("name"), "name", RecipeService.MAX_NAME, true, true);
        Integer servings = number(value.get("servings"), "servings", RecipeService.MAX_SERVINGS);
        Integer minutes =
                number(
                        value.get("preparationMinutes"),
                        "preparationMinutes",
                        RecipeService.MAX_MINUTES);
        List<Line> lines = parseLines(value.get("ingredients"));
        List<String> steps = parseSteps(value.get("steps"), extended && value.has("stepDetails"));
        Cooking cooking = extended ? parseCookingFields(value, steps.size()) : null;
        List<String> diet = new ArrayList<>();
        JsonNode rawDiet = value.get("diet");
        if (rawDiet != null) {
            array(rawDiet, "diet", 0, 2);
            for (JsonNode item : rawDiet) {
                String claim = text(item, "diet", 10, true, true);
                if (!Set.of("vegan", "vegetarian").contains(claim) || diet.contains(claim))
                    throw invalid("diet");
                diet.add(claim);
            }
        }
        return new Document(
                version,
                name,
                language,
                servings,
                minutes,
                List.copyOf(diet),
                List.copyOf(lines),
                List.copyOf(steps),
                cooking == null ? null : cooking.stepDetails(),
                cooking == null ? null : cooking.variants());
    }

    private static List<Line> parseLines(JsonNode ingredients) {
        List<Line> lines = new ArrayList<>();
        array(ingredients, "ingredients", 1, RecipeService.MAX_INGREDIENTS);
        for (JsonNode line : ingredients) {
            fields(line, "name", "ingredientId", "quantity");
            String ingredientName = text(line.get("name"), "ingredients", 100, true, true);
            JsonNode id = line.get("ingredientId");
            Long ingredientId = null;
            if (id != null && !id.isNull()) {
                if (!id.isIntegralNumber()
                        || !id.canConvertToLong()
                        || id.longValue() < 1
                        || id.longValue() > 9_007_199_254_740_991L) throw invalid("ingredients");
                ingredientId = id.longValue();
            }
            String quantity =
                    text(
                            line.get("quantity"),
                            "ingredients",
                            RecipeService.MAX_QUANTITY,
                            false,
                            true);
            lines.add(new Line(ingredientName, ingredientId, quantity));
        }
        return List.copyOf(lines);
    }

    private static List<String> parseSteps(JsonNode raw, boolean singleLine) {
        array(raw, "instructions", 1, 100);
        List<String> steps = new ArrayList<>();
        for (JsonNode step : raw)
            steps.add(text(step, "instructions", RecipeService.MAX_INSTRUCTIONS, true, singleLine));
        if (String.join("\n", steps).length() > RecipeService.MAX_INSTRUCTIONS)
            throw ApiException.validation("instructions", "TOO_LONG");
        return List.copyOf(steps);
    }

    static Cooking parseCooking(JsonNode value, int steps) {
        if (value == null || value.isNull()) return null;
        fields(value, "stepDetails", "variants");
        return parseCookingFields(value, steps);
    }

    private static Cooking parseCookingFields(JsonNode value, int steps) {
        List<StepDetail> details = parseDetails(value.get("stepDetails"), steps);
        List<Variant> variants = null;
        JsonNode raw = value.get("variants");
        if (raw != null && !raw.isNull()) {
            array(raw, "other", 0, 2);
            variants = new ArrayList<>();
            Set<String> kinds = new HashSet<>();
            for (JsonNode item : raw) {
                fields(
                        item,
                        "kind",
                        "ingredients",
                        "steps",
                        "stepDetails",
                        "servings",
                        "preparationMinutes");
                String kind = text(item.get("kind"), "other", 10, true, true);
                if (!Set.of("vegan", "vegetarian").contains(kind) || !kinds.add(kind))
                    throw invalid("other");
                List<String> instructions = parseSteps(item.get("steps"), true);
                variants.add(
                        new Variant(
                                kind,
                                parseLines(item.get("ingredients")),
                                instructions,
                                parseDetails(item.get("stepDetails"), instructions.size()),
                                number(
                                        item.get("servings"),
                                        "servings",
                                        RecipeService.MAX_SERVINGS),
                                number(
                                        item.get("preparationMinutes"),
                                        "preparationMinutes",
                                        RecipeService.MAX_MINUTES)));
            }
            variants = List.copyOf(variants);
        }
        Cooking data = new Cooking(details, variants);
        return data.empty() ? null : data;
    }

    private static List<StepDetail> parseDetails(JsonNode raw, int steps) {
        if (raw == null || raw.isNull()) return null;
        array(raw, "instructions", 0, 100);
        if (raw.size() > 0 && steps > 100) throw invalid("instructions");
        Set<Integer> indexes = new HashSet<>();
        List<StepDetail> result = new ArrayList<>();
        int length = 0;
        for (JsonNode item : raw) {
            fields(
                    item,
                    "stepIndex",
                    "details",
                    "beginner",
                    "readyWhen",
                    "commonMistakes",
                    "durationMinutes",
                    "heat");
            JsonNode index = item.get("stepIndex");
            if (index == null
                    || !index.isIntegralNumber()
                    || !index.canConvertToInt()
                    || index.intValue() < 0
                    || index.intValue() >= steps
                    || !indexes.add(index.intValue())) throw invalid("instructions");
            String details = text(item.get("details"), "instructions", 2000, false, false);
            String beginner = text(item.get("beginner"), "instructions", 2000, false, false);
            String ready = text(item.get("readyWhen"), "instructions", 2000, false, false);
            String mistakes = text(item.get("commonMistakes"), "instructions", 2000, false, false);
            String heat = text(item.get("heat"), "instructions", 11, false, true);
            if (heat != null && !Set.of("low", "medium", "medium-high", "high").contains(heat))
                throw invalid("instructions");
            Integer duration = number(item.get("durationMinutes"), "instructions", 180);
            for (String part : new String[] {details, beginner, ready, mistakes})
                if (part != null) length += part.length();
            if (length > 16000) throw ApiException.validation("instructions", "TOO_LONG");
            result.add(
                    new StepDetail(
                            index.intValue(), details, beginner, ready, mistakes, duration, heat));
        }
        return List.copyOf(result);
    }

    static void fields(JsonNode node, String... allowed) {
        if (node == null || !node.isObject()) throw invalid("other");
        Set<String> names = new HashSet<>(List.of(allowed));
        for (String field : node.propertyNames()) {
            if (!names.contains(field)) throw invalid("other");
        }
    }

    private static void array(JsonNode node, String field, int min, int max) {
        if (node == null || !node.isArray() || node.size() < min) throw invalid(field);
        if (node.size() > max) throw ApiException.validation(field, "TOO_MANY");
    }

    static String text(JsonNode node, String field, int max, boolean required, boolean singleLine) {
        if (node == null || node.isNull()) {
            if (required) throw ApiException.validation(field, "REQUIRED");
            return null;
        }
        if (!node.isTextual()) throw invalid(field);
        String raw = node.asString();
        if (raw.length() > max) throw ApiException.validation(field, "TOO_LONG");
        if (singleLine ? Input.hasControlOrLineBreak(raw) : Input.hasControlCharacters(raw))
            throw ApiException.validation(field, "INVALID_CHARACTERS");
        String text = raw.strip();
        if (text.isBlank()) {
            if (required) throw ApiException.validation(field, "REQUIRED");
            return null;
        }
        return text;
    }

    private static Integer number(JsonNode node, String field, int max) {
        if (node == null || node.isNull()) return null;
        if (!node.isIntegralNumber()
                || !node.canConvertToInt()
                || node.intValue() < 1
                || node.intValue() > max) throw ApiException.validation(field, "OUT_OF_RANGE");
        return node.intValue();
    }

    static ApiException invalid(String field) {
        return ApiException.validation(field, "INVALID");
    }
}
