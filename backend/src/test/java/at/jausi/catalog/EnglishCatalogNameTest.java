package at.jausi.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.text.Collator;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

/**
 * Issue #180 part 2: every catalog ingredient has an English name in column ingredient.name_en. The
 * client asks for a language with the Accept-Language header (api/openapi.yaml); German is the
 * default for a missing or unsupported language. Names in /api/ingredients, /api/pantry and
 * /api/recipes and the suggestion search follow that language; ids stay the same. Catalog ids from
 * data/seed/ingredients.csv: 1 Tomate, 3 Zwiebel, 108 Reis.
 */
@ApiTest
class EnglishCatalogNameTest {
    private static final long TOMATO = 1;
    private static final long ONION = 3;
    private static final long RICE = 108;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    private static List<String> names(JsonNode items) {
        List<String> names = new ArrayList<>();
        for (JsonNode item : items) {
            names.add(item.path("name").asString(""));
        }
        return names;
    }

    private static ApiResponse ok(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        return response;
    }

    private ApiClient client() {
        return TestAccount.register(port).client();
    }

    // Migration

    @Test
    void everyCatalogIngredientHasANonEmptyEnglishName() {
        Integer total = jdbc.queryForObject("select count(*) from ingredient", Integer.class);
        Integer missing =
                jdbc.queryForObject(
                        "select count(*) from ingredient where name_en is null or btrim(name_en) = ''",
                        Integer.class);
        assertThat(total).isGreaterThanOrEqualTo(218);
        assertThat(missing).isZero();
    }

    @Test
    void englishNamesAreUniqueIgnoringCaseSoSuggestionsStayDistinguishable() {
        List<String> duplicates =
                jdbc.queryForList(
                        """
                        select lower(name_en) from ingredient group by lower(name_en) having count(*) > 1\
                        """,
                        String.class);
        assertThat(duplicates).isEmpty();
    }

    @Test
    void englishNamesAreTrimmedAndSensiblyTranslated() {
        Integer untrimmed =
                jdbc.queryForObject(
                        "select count(*) from ingredient where name_en <> btrim(name_en)",
                        Integer.class);
        assertThat(untrimmed).isZero();
        Map<Long, String> expected = Map.of(TOMATO, "Tomato", ONION, "Onion", RICE, "Rice");
        expected.forEach((id, name) ->
                assertThat(
                                jdbc.queryForObject(
                                        "select name_en from ingredient where id = ?",
                                        String.class,
                                        id))
                        .as("name_en of id %d", id)
                        .isEqualTo(name));
    }

    // GET /api/ingredients

    @Test
    void withoutLanguageNamesAndSearchStayGerman() {
        ApiClient client = client();
        JsonNode german = ok(client.get("/api/ingredients?search=tom")).json();
        assertThat(german.get(0).path("id").asLong()).isEqualTo(TOMATO);
        assertThat(german.get(0).path("name").asString()).isEqualTo("Tomate");
        assertThat(ok(client.get("/api/ingredients?search=tomato")).json()).isEmpty();
    }

    @Test
    void englishReturnsEnglishNamesAndSearchesThem() {
        ApiClient client = client().header("Accept-Language", "en");
        JsonNode english = ok(client.get("/api/ingredients?search=tomato")).json();
        assertThat(english).isNotEmpty();
        assertThat(english.get(0).path("id").asLong()).isEqualTo(TOMATO);
        assertThat(english.get(0).path("name").asString()).isEqualTo("Tomato");
        assertThat(names(ok(client.get("/api/ingredients?search=TOM")).json()))
                .first()
                .isEqualTo("Tomato");
        // German names are not searched in English.
        assertThat(ok(client.get("/api/ingredients?search=Erdäpfel")).json()).isEmpty();
    }

    @Test
    void englishWholeCatalogUsesEveryEnglishNameSortedAlphabetically() {
        ApiClient client = client().header("Accept-Language", "en");
        JsonNode catalog = ok(client.get("/api/ingredients")).json();
        Integer total = jdbc.queryForObject("select count(*) from ingredient", Integer.class);
        assertThat(catalog).hasSize(total);
        for (JsonNode ingredient : catalog) {
            String expected =
                    jdbc.queryForObject(
                            "select name_en from ingredient where id = ?",
                            String.class,
                            ingredient.path("id").asLong());
            assertThat(ingredient.path("name").asString()).isEqualTo(expected);
        }
        List<String> names = names(catalog);
        List<String> sorted = new ArrayList<>(names);
        sorted.sort(Collator.getInstance(Locale.ENGLISH));
        assertThat(names).isEqualTo(sorted);
    }

    @Test
    void languageFollowsTheFirstSupportedAcceptLanguageEntry() {
        ApiClient client = client();
        for (String header : List.of("en-GB,en;q=0.9", "fr-FR,en;q=0.5", "EN")) {
            client.header("Accept-Language", header);
            assertThat(
                            ok(client.get("/api/ingredients?search=tomato"))
                                    .json()
                                    .get(0)
                                    .path("name")
                                    .asString())
                    .as(header)
                    .isEqualTo("Tomato");
        }
        for (String header : List.of("de", "de-AT,en;q=0.8", "fr", "*", "")) {
            client.header("Accept-Language", header);
            assertThat(names(ok(client.get("/api/ingredients?search=tom")).json()))
                    .as(header)
                    .first()
                    .isEqualTo("Tomate");
        }
    }

    @Test
    void responsesDeclareThatTheyDependOnTheLanguage() {
        ApiClient client = client().header("Accept-Language", "en");
        for (String path : List.of("/api/ingredients", "/api/pantry", "/api/recipes")) {
            ApiResponse response = ok(client.get(path));
            assertThat(
                            String.join(",", response.headers().allValues("vary"))
                                    .toLowerCase(Locale.ROOT))
                    .as(path)
                    .contains("accept-language");
            assertThat(response.headers().firstValue("content-language")).as(path).hasValue("en");
        }
        client.removeHeader("Accept-Language");
        assertThat(ok(client.get("/api/ingredients")).headers().firstValue("content-language"))
                .hasValue("de");
    }

    // Names in pantry and recipes

    @Test
    void pantryShowsNamesInTheLanguageSortedInThatLanguage() {
        ApiClient client = client();
        assertThat(client.put("/api/pantry/" + TOMATO, null).status()).isIn(200, 201, 204);
        assertThat(client.put("/api/pantry/" + ONION, null).status()).isIn(200, 201, 204);

        assertThat(names(ok(client.get("/api/pantry")).json()))
                .containsExactly("Tomate", "Zwiebel");
        client.header("Accept-Language", "en");
        assertThat(names(ok(client.get("/api/pantry")).json())).containsExactly("Onion", "Tomato");
    }

    @Test
    void recipesShowCatalogNamesInTheLanguageAndKeepTheRecipeName() {
        ApiClient client = client();
        ApiResponse created =
                client.post(
                        "/api/recipes",
                        Map.of(
                                "name", "Tomatenreis",
                                "ingredients",
                                        List.of(
                                                Map.of("ingredientId", RICE),
                                                Map.of("ingredientId", TOMATO)),
                                "instructions", "Kochen."));
        assertThat(created.status()).as(created.toString()).isEqualTo(201);
        long id = created.json().path("id").asLong();

        client.header("Accept-Language", "en");
        JsonNode recipe = ok(client.get("/api/recipes/" + id)).json();
        assertThat(recipe.path("name").asString()).isEqualTo("Tomatenreis");
        assertThat(names(recipe.path("ingredients"))).containsExactlyInAnyOrder("Rice", "Tomato");

        JsonNode archive = ok(client.get("/api/recipes")).json();
        assertThat(archive).hasSize(1);
        assertThat(names(archive.get(0).path("ingredients")))
                .containsExactlyInAnyOrder("Rice", "Tomato");

        client.removeHeader("Accept-Language");
        assertThat(names(ok(client.get("/api/recipes/" + id)).json().path("ingredients")))
                .containsExactlyInAnyOrder("Reis", "Tomate");
    }
}
