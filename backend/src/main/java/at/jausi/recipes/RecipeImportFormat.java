package at.jausi.recipes;

import at.jausi.web.ApiException;
import at.jausi.web.Input;
import at.jausi.web.Language;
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

    record Document(
            String schemaVersion,
            String name,
            String language,
            Integer servings,
            Integer preparationMinutes,
            List<String> diet,
            List<Line> ingredients,
            List<String> steps) {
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
                    steps);
        }
    }

    static Document parse(JsonNode value) {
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
        if (!"1.0".equals(text(value.get("schemaVersion"), "schemaVersion", 3, true, true)))
            throw invalid("schemaVersion");
        String language = text(value.get("language"), "language", 2, true, true);
        if (!Set.of("de", "en").contains(language)) throw invalid("language");
        String name = text(value.get("name"), "name", RecipeService.MAX_NAME, true, true);
        Integer servings = number(value.get("servings"), "servings", RecipeService.MAX_SERVINGS);
        Integer minutes =
                number(
                        value.get("preparationMinutes"),
                        "preparationMinutes",
                        RecipeService.MAX_MINUTES);
        List<Line> lines = new ArrayList<>();
        JsonNode ingredients = value.get("ingredients");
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
        List<String> steps = new ArrayList<>();
        JsonNode rawSteps = value.get("steps");
        array(rawSteps, "instructions", 1, 100);
        for (JsonNode step : rawSteps)
            steps.add(text(step, "instructions", RecipeService.MAX_INSTRUCTIONS, true, false));
        if (String.join("\n", steps).length() > RecipeService.MAX_INSTRUCTIONS)
            throw ApiException.validation("instructions", "TOO_LONG");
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
                "1.0",
                name,
                language,
                servings,
                minutes,
                List.copyOf(diet),
                List.copyOf(lines),
                List.copyOf(steps));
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
