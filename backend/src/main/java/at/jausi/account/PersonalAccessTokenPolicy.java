package at.jausi.account;

import java.util.List;
import java.util.regex.Pattern;

/** Only listed product operations can use personal tokens. New API methods default to denied. */
public final class PersonalAccessTokenPolicy {
    private PersonalAccessTokenPolicy() {}

    private record Rule(String method, Pattern path, String scope) {
        Rule(String method, String path, String scope) {
            this(method, Pattern.compile(path), scope);
        }
    }

    private static final List<Rule> RULES =
            List.of(
                    new Rule("GET", "/api/ingredients", "ingredients:read"),
                    new Rule("GET", "/api/pantry", "pantry:read"),
                    new Rule("PUT", "/api/pantry/[1-9][0-9]{0,18}", "pantry:write"),
                    new Rule("DELETE", "/api/pantry/[1-9][0-9]{0,18}", "pantry:write"),
                    new Rule("PUT", "/api/pantry/[1-9][0-9]{0,18}/used-up", "pantry:write"),
                    new Rule("GET", "/api/household", "household:read"),
                    new Rule("GET", "/api/household/pantry", "household:read"),
                    new Rule(
                            "PUT",
                            "/api/household/pantry/[1-9][0-9]{0,18}",
                            "household:pantry:write"),
                    new Rule(
                            "DELETE",
                            "/api/household/pantry/[1-9][0-9]{0,18}",
                            "household:pantry:write"),
                    new Rule(
                            "PUT",
                            "/api/household/pantry/[1-9][0-9]{0,18}/used-up",
                            "household:pantry:write"),
                    new Rule("GET", "/api/shopping-lists", "shopping:read"),
                    new Rule("POST", "/api/shopping-lists", "shopping:write"),
                    new Rule("GET", "/api/shopping-lists/[1-9][0-9]{0,18}", "shopping:read"),
                    new Rule("PUT", "/api/shopping-lists/[1-9][0-9]{0,18}", "shopping:write"),
                    new Rule("DELETE", "/api/shopping-lists/[1-9][0-9]{0,18}", "shopping:write"),
                    new Rule(
                            "POST",
                            "/api/shopping-lists/[1-9][0-9]{0,18}/finish",
                            "shopping:write"),
                    new Rule(
                            "PUT",
                            "/api/shopping-lists/[1-9][0-9]{0,18}/retention",
                            "shopping:write"),
                    new Rule(
                            "POST", "/api/shopping-lists/[1-9][0-9]{0,18}/items", "shopping:write"),
                    new Rule(
                            "PUT",
                            "/api/shopping-lists/[1-9][0-9]{0,18}/items/[1-9][0-9]{0,18}",
                            "shopping:write"),
                    new Rule(
                            "PATCH",
                            "/api/shopping-lists/[1-9][0-9]{0,18}/items/[1-9][0-9]{0,18}",
                            "shopping:write"),
                    new Rule(
                            "DELETE",
                            "/api/shopping-lists/[1-9][0-9]{0,18}/items/[1-9][0-9]{0,18}",
                            "shopping:write"),
                    new Rule("GET", "/api/shopping-history", "shopping:read"),
                    new Rule("GET", "/api/shopping-favorites", "shopping:read"),
                    new Rule(
                            "DELETE", "/api/shopping-favorites/[1-9][0-9]{0,18}", "shopping:write"),
                    new Rule("GET", "/api/recipes", "recipes:read"),
                    new Rule("POST", "/api/recipes", "recipes:write"),
                    new Rule("GET", "/api/recipes/starter/[A-Za-z0-9_-]{1,80}", "recipes:read"),
                    new Rule("GET", "/api/recipes/[1-9][0-9]{0,18}", "recipes:read"),
                    new Rule("PUT", "/api/recipes/[1-9][0-9]{0,18}", "recipes:write"),
                    new Rule("DELETE", "/api/recipes/[1-9][0-9]{0,18}", "recipes:write"));

    public static List<String> scopes() {
        return RULES.stream().map(Rule::scope).distinct().sorted().toList();
    }

    public static String required(String method, String path) {
        if (method == null || path == null) return null;
        return RULES.stream()
                .filter(rule -> rule.method().equals(method) && rule.path().matcher(path).matches())
                .map(Rule::scope)
                .findFirst()
                .orElse(null);
    }
}
