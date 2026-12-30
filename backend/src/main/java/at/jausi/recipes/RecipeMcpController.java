package at.jausi.recipes;

import at.jausi.account.RecipeIntegrationAccess;
import at.jausi.account.RecipeIntegrationAccess.Authorization;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.web.ApiException;
import at.jausi.web.Language;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Minimal stateless JSON-response MCP transport. No subscriptions, streaming, arbitrary URL
 * fetching, publishing or account administration. Protocol references:
 * https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
 * https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
 */
@RestController
class RecipeMcpController {
    private static final String MODERN = "2026-07-28";
    private static final String LEGACY = "2025-11-25";
    private static final List<String> VERSIONS =
            List.of(MODERN, LEGACY, "2025-06-18", "2025-03-26");
    private static final Map<String, String> SERVER =
            Map.of("name", "jausi-recipes", "version", "1.0.0");
    private final RecipeIntegrationAccess access;
    private final IngredientCatalog catalog;
    private final RecipeService recipes;
    private final RecipeImportService imports;
    private final CatalogRecipeService editorial;
    private final JsonMapper json;
    private final JsonNode portable;

    RecipeMcpController(
            RecipeIntegrationAccess access,
            IngredientCatalog catalog,
            RecipeService recipes,
            RecipeImportService imports,
            CatalogRecipeService editorial,
            JsonMapper json) {
        this.access = access;
        this.catalog = catalog;
        this.recipes = recipes;
        this.imports = imports;
        this.editorial = editorial;
        this.json = json;
        try (var stream =
                new ClassPathResource("recipes/portable-recipe-v1.json").getInputStream()) {
            JsonNode legacy = json.readTree(stream);
            try (var extended =
                    new ClassPathResource("recipes/portable-recipe-v1.1.json").getInputStream()) {
                ObjectNode union = json.createObjectNode();
                union.putArray("oneOf").add(legacy).add(json.readTree(extended));
                portable = union;
            }
        } catch (IOException e) {
            throw new IllegalStateException("Portable recipe schema missing.", e);
        }
    }

    @GetMapping("/api/v1/external/mcp")
    ResponseEntity<Void> noStream(
            @RequestHeader(value = "Authorization", required = false) String bearer,
            @RequestHeader(value = "Origin", required = false) String origin) {
        if (origin != null)
            return ResponseEntity.status(403).cacheControl(CacheControl.noStore()).build();
        authenticate(bearer);
        return ResponseEntity.status(405)
                .header("Allow", "POST")
                .cacheControl(CacheControl.noStore())
                .build();
    }

    @PostMapping("/api/v1/external/mcp")
    ResponseEntity<?> handle(
            @RequestHeader(value = "Authorization", required = false) String bearer,
            @RequestHeader(value = "Origin", required = false) String origin,
            @RequestHeader(value = "MCP-Protocol-Version", required = false) String version,
            @RequestHeader(value = "Mcp-Method", required = false) String methodHeader,
            @RequestHeader(value = "Mcp-Name", required = false) String nameHeader,
            @RequestBody JsonNode request) {
        // This is a server-to-server interface. Browser origins are not accepted.
        if (origin != null)
            return ResponseEntity.status(403).cacheControl(CacheControl.noStore()).build();
        Authorization grant = authenticate(bearer);
        if (!request.isObject()
                || !"2.0".equals(request.path("jsonrpc").asString())
                || !request.path("method").isTextual())
            return error(400, null, -32600, "Invalid request", null);
        JsonNode id = request.get("id");
        String method = request.path("method").asString();
        JsonNode params = request.path("params");
        boolean modern =
                MODERN.equals(version)
                        || MODERN.equals(
                                params.path("_meta")
                                        .path("io.modelcontextprotocol/protocolVersion")
                                        .asString());
        if (version != null && !VERSIONS.contains(version))
            return error(
                    400,
                    id,
                    -32022,
                    "Unsupported protocol version",
                    Map.of("supported", VERSIONS, "requested", version));
        if (modern
                && (!MODERN.equals(version)
                        || !MODERN.equals(
                                params.path("_meta")
                                        .path("io.modelcontextprotocol/protocolVersion")
                                        .asString())
                        || !method.equals(methodHeader)
                        || ("tools/call".equals(method)
                                && !params.path("name").asString().equals(nameHeader))))
            return error(400, id, -32600, "Protocol header mismatch", null);
        if (id == null) {
            if ("notifications/initialized".equals(method)
                    || "notifications/cancelled".equals(method))
                return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
            return error(400, null, -32600, "Request ID required", null);
        }
        if (!id.isIntegralNumber() && !id.isTextual())
            return error(400, null, -32600, "Invalid request ID", null);
        if ("initialize".equals(method)) {
            String desired = params.path("protocolVersion").asString();
            String negotiated =
                    VERSIONS.contains(desired) && !MODERN.equals(desired) ? desired : LEGACY;
            return result(
                    id,
                    Map.of(
                            "protocolVersion",
                            negotiated,
                            "capabilities",
                            Map.of("tools", Map.of()),
                            "serverInfo",
                            SERVER),
                    false);
        }
        if ("server/discover".equals(method)) {
            return result(
                    id,
                    Map.of(
                            "supportedVersions",
                            VERSIONS,
                            "capabilities",
                            Map.of("tools", Map.of()),
                            "cacheScope",
                            "private",
                            "ttlMs",
                            0),
                    true);
        }
        if ("ping".equals(method)) return result(id, Map.of(), modern);
        if ("tools/list".equals(method))
            return result(id, Map.of("tools", toolList(grant)), modern);
        if (!"tools/call".equals(method))
            return error(modern ? 404 : 200, id, -32601, "Method not found", null);
        if (!params.path("name").isTextual())
            return error(400, id, -32602, "Invalid tool call", null);
        String name = params.path("name").asString();
        JsonNode args = params.get("arguments");
        if (args == null) args = json.createObjectNode();
        if (!args.isObject()) return error(400, id, -32602, "Invalid arguments", null);
        try {
            Object value = execute(name, args, grant);
            return result(
                    id,
                    Map.of(
                            "content",
                            List.of(Map.of("type", "text", "text", json.writeValueAsString(value))),
                            "structuredContent",
                            Map.of("data", value),
                            "isError",
                            false),
                    modern);
        } catch (ApiException denied) {
            // Do not leak stack traces, secrets, or stored private data in tool errors.
            return result(
                    id,
                    Map.of(
                            "content",
                            List.of(Map.of("type", "text", "text", denied.getMessage())),
                            "isError",
                            true),
                    modern);
        }
    }

    private Authorization authenticate(String bearer) {
        return bearer != null && bearer.startsWith("Bearer jo_")
                ? access.authenticateMcp(bearer)
                : access.authenticate(bearer);
    }

    private Object execute(String name, JsonNode args, Authorization grant) {
        return switch (name) {
            case "search_ingredients" -> {
                grant.require(RecipeIntegrationAccess.INGREDIENTS);
                RecipeImportFormat.fields(args, "search");
                String search =
                        RecipeImportFormat.text(args.get("search"), "ingredients", 100, true, true);
                Language language = Language.current();
                yield catalog.suggest(search, language).stream()
                        .limit(50)
                        .map(row ->
                                new RecipeImportService.Candidate(
                                        row.getId(), row.getName(language)))
                        .toList();
            }
            case "search_recipes" -> {
                long owner = grant.require(RecipeIntegrationAccess.READ);
                RecipeImportFormat.fields(args, "search");
                String search =
                        RecipeImportFormat.text(args.get("search"), "name", 100, false, true);
                yield recipes.list(owner).stream()
                        .filter(recipe ->
                                search == null
                                        || recipe.name()
                                                .toLowerCase(Locale.ROOT)
                                                .contains(search.toLowerCase(Locale.ROOT)))
                        .limit(50)
                        .toList();
            }
            case "get_recipe" -> {
                long owner = grant.require(RecipeIntegrationAccess.READ);
                RecipeImportFormat.fields(args, "id");
                JsonNode id = args.get("id");
                if (id == null
                        || !id.isIntegralNumber()
                        || !id.canConvertToLong()
                        || id.longValue() <= 0) throw RecipeImportFormat.invalid("other");
                yield imports.export(owner, id.longValue());
            }
            case "validate_recipe" -> {
                grant.require(RecipeIntegrationAccess.WRITE);
                RecipeImportFormat.fields(args, "recipe");
                yield imports.preview(args.get("recipe"));
            }
            case "create_personal_recipe" -> {
                var saved = imports.confirm(grant.require(RecipeIntegrationAccess.WRITE), args);
                String cookUrl = access.cookingUrl(saved.id());
                if (cookUrl == null) yield saved;
                ObjectNode response = json.valueToTree(saved);
                response.put("cookUrl", cookUrl);
                yield response;
            }
            case "propose_catalog_recipe" ->
                    editorial.create(grant.require(RecipeIntegrationAccess.PROPOSE), args, true);
            default -> throw ApiException.notFound("Unknown or unavailable tool.");
        };
    }

    private List<Map<String, Object>> toolList(Authorization grant) {
        List<Map<String, Object>> tools = new ArrayList<>();
        if (grant.scopes().contains(RecipeIntegrationAccess.INGREDIENTS))
            tools.add(
                    tool(
                            "search_ingredients",
                            RecipeIntegrationAccess.INGREDIENTS,
                            "Find catalog ingredient IDs; suggestions are not automatic"
                                    + " substitutions.",
                            Map.of("search", Map.of("type", "string", "maxLength", 100)),
                            List.of("search"),
                            true));
        if (grant.scopes().contains(RecipeIntegrationAccess.READ)) {
            tools.add(
                    tool(
                            "search_recipes",
                            RecipeIntegrationAccess.READ,
                            "Find recipes in the granting user's personal archive.",
                            Map.of("search", Map.of("type", "string", "maxLength", 100)),
                            List.of(),
                            true));
            tools.add(
                    tool(
                            "get_recipe",
                            RecipeIntegrationAccess.READ,
                            "Read one personal recipe in the portable format.",
                            Map.of("id", Map.of("type", "integer", "minimum", 1)),
                            List.of("id"),
                            true));
        }
        if (grant.scopes().contains(RecipeIntegrationAccess.WRITE)) {
            tools.add(
                    tool(
                            "validate_recipe",
                            RecipeIntegrationAccess.WRITE,
                            "Validate portable recipe 1.0 or 1.1, including optional step help and"
                                    + " explicit vegetarian/vegan variants; review all ingredient"
                                    + " mappings; never saves.",
                            Map.of("recipe", portable),
                            List.of("recipe"),
                            true));
            tools.add(
                    tool(
                            "create_personal_recipe",
                            RecipeIntegrationAccess.WRITE,
                            "Save an explicitly approved personal recipe, including optional 1.1"
                                    + " step help and variants. Reuse the same UUID on retries.",
                            Map.of(
                                    "requestId",
                                    Map.of("type", "string", "format", "uuid"),
                                    "recipe",
                                    portable),
                            List.of("requestId", "recipe"),
                            false));
        }
        if (grant.scopes().contains(RecipeIntegrationAccess.PROPOSE))
            tools.add(
                    tool(
                            "propose_catalog_recipe",
                            RecipeIntegrationAccess.PROPOSE,
                            "Create an editorial draft in German and/or English; never publishes.",
                            Map.of("de", portable, "en", portable),
                            List.of(),
                            false));
        return List.copyOf(tools);
    }

    private Map<String, Object> tool(
            String name,
            String scope,
            String description,
            Map<String, ?> properties,
            List<String> required,
            boolean readOnly) {
        Map<String, Object> descriptor =
                new java.util.LinkedHashMap<>(
                        Map.of(
                                "name",
                                name,
                                "description",
                                description,
                                "inputSchema",
                                Map.of(
                                        "type",
                                        "object",
                                        "properties",
                                        properties,
                                        "required",
                                        required,
                                        "additionalProperties",
                                        false),
                                "annotations",
                                Map.of(
                                        "readOnlyHint",
                                        readOnly,
                                        "destructiveHint",
                                        false,
                                        "openWorldHint",
                                        false)));
        // See https://developers.openai.com/plugins/build/auth. Only advertise OAuth
        // for its separately enabled resource; authorization still happens server side.
        if (access.oauthEnabled()) {
            descriptor.put(
                    "_meta",
                    Map.of(
                            "securitySchemes",
                            List.of(Map.of("type", "oauth2", "scopes", List.of(scope)))));
        }
        return Map.copyOf(descriptor);
    }

    private ResponseEntity<ObjectNode> result(JsonNode id, Map<String, ?> value, boolean modern) {
        ObjectNode envelope = json.createObjectNode().put("jsonrpc", "2.0");
        envelope.set("id", id);
        ObjectNode result = json.valueToTree(value);
        if (modern) {
            result.put("resultType", "complete");
            result.set(
                    "_meta",
                    json.valueToTree(Map.of("io.modelcontextprotocol/serverInfo", SERVER)));
        }
        envelope.set("result", result);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(envelope);
    }

    private ResponseEntity<ObjectNode> error(
            int status, JsonNode id, int code, String message, Object data) {
        ObjectNode envelope = json.createObjectNode().put("jsonrpc", "2.0");
        if (id == null) envelope.putNull("id");
        else envelope.set("id", id);
        ObjectNode error = envelope.putObject("error").put("code", code).put("message", message);
        if (data != null) error.set("data", json.valueToTree(data));
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(envelope);
    }
}
