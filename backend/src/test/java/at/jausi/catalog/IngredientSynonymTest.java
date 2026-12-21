package at.jausi.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.io.BufferedReader;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

/**
 * Issue #197: every catalog ingredient may have extra search terms (synonyms) per language. A
 * synonym finds the same ingredient (same id); the result shows the catalog name, never the
 * synonym, and each ingredient at most once. Case and ranking work as for names (exact, starts
 * with, later word starts with, any other match), using the best matching term.
 *
 * <p>Seed format (see scripts/test_generate_ingredient_catalog.py): data/seed/ingredients.csv has
 * the columns {@code synonyms} (German) and {@code synonyms_en} (English); several terms are
 * separated by {@code |}, an empty cell means none.
 */
@ApiTest
class IngredientSynonymTest {
    private static final Path INGREDIENTS_CSV = Path.of("..", "data", "seed", "ingredients.csv");

    /** Catalog ids from data/seed/ingredients.csv. */
    private static final long TOMATE = 1;

    private static final long ERDAEPFEL = 2;
    private static final long MELANZANI = 11;
    private static final long SUESSKARTOFFEL = 32;
    private static final long KREN = 47;
    private static final long SCHLAGOBERS = 74;
    private static final long TOPFEN = 77;
    private static final long FASCHIERTES = 97;
    private static final long SEMMELBROESEL = 122;
    private static final long SEMMEL = 125;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    private static JsonNode ok(ApiResponse response) {
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        return response.json();
    }

    private static List<Long> ids(JsonNode items) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode item : items) {
            ids.add(item.path("id").asLong());
        }
        return ids;
    }

    private ApiClient client() {
        return TestAccount.register(port).client();
    }

    private String catalogName(long id) {
        return jdbc.queryForObject("select name from ingredient where id = ?", String.class, id);
    }

    @Test
    void christmasIngredientsAreInTheCatalogInBothLanguages() {
        ApiClient client = client();
        Map<String, String> german =
                Map.of(
                        "Sternanis", "Sternanis",
                        "Kardamom", "Kardamom",
                        "Lebkuchengewürz", "Lebkuchengewürz",
                        "Apfelsaft", "Apfelsaft",
                        "Orangensaft", "Orangensaft",
                        "Marzipan", "Marzipan",
                        "Preiselbeeren", "Preiselbeeren",
                        "Maroni", "Maroni",
                        "Gans", "Gans");
        german.forEach((search, name) -> {
            JsonNode found = ok(client.get("/api/ingredients?search=" + search));
            assertThat(found).as(search).isNotEmpty();
            assertThat(found.get(0).path("name").asString()).as(search).isEqualTo(name);
        });
        assertThat(ok(client.get("/api/ingredients?search=Wasser")).findValuesAsString("name"))
                .as("water is deliberately not in the catalog")
                .doesNotContain("Wasser");
    }

    @Test
    void germanSynonymFindsTheCatalogIngredientWithItsCatalogName() {
        ApiClient client = client();
        Map<String, Long> examples =
                Map.of(
                        "Kartoffeln",
                        ERDAEPFEL,
                        "Paradeiser",
                        TOMATE,
                        "Sahne",
                        SCHLAGOBERS,
                        "Quark",
                        TOPFEN,
                        "Hackfleisch",
                        FASCHIERTES,
                        "Meerrettich",
                        KREN,
                        "Aubergine",
                        MELANZANI,
                        "Brötchen",
                        SEMMEL);
        examples.forEach((synonym, id) -> {
            JsonNode found = ok(client.get("/api/ingredients?search=" + synonym));
            assertThat(found).as(synonym).isNotEmpty();
            assertThat(found.get(0).path("id").asLong()).as(synonym).isEqualTo(id);
            assertThat(found.get(0).path("name").asString()).as(synonym).isEqualTo(catalogName(id));
        });
    }

    @Test
    void catalogNameStillFindsTheIngredientSoBothDirectionsWork() {
        ApiClient client = client();
        assertThat(ids(ok(client.get("/api/ingredients?search=Erdäpfel"))))
                .first()
                .isEqualTo(ERDAEPFEL);
        assertThat(ids(ok(client.get("/api/ingredients?search=Kartoffeln"))))
                .first()
                .isEqualTo(ERDAEPFEL);
        assertThat(ids(ok(client.get("/api/ingredients?search=Tomate")))).first().isEqualTo(TOMATE);
        assertThat(ids(ok(client.get("/api/ingredients?search=Paradeiser"))))
                .first()
                .isEqualTo(TOMATE);
    }

    @Test
    void synonymSearchIgnoresCase() {
        ApiClient client = client();
        assertThat(ids(ok(client.get("/api/ingredients?search=KARTOFFELN"))))
                .first()
                .isEqualTo(ERDAEPFEL);
        assertThat(ids(ok(client.get("/api/ingredients?search=paradeiser"))))
                .first()
                .isEqualTo(TOMATE);
        assertThat(ids(ok(client.get("/api/ingredients?search=bRÖTCHEN"))))
                .first()
                .isEqualTo(SEMMEL);
    }

    @Test
    void synonymPrefixRanksLikeANamePrefix() {
        ApiClient client = client();
        // "kartoff" starts the synonym Kartoffeln (rank 1) but is inside Süßkartoffel (rank 3).
        List<Long> kartoff = ids(ok(client.get("/api/ingredients?search=kartoff")));
        assertThat(kartoff).contains(ERDAEPFEL, SUESSKARTOFFEL);
        assertThat(kartoff.indexOf(ERDAEPFEL)).isLessThan(kartoff.indexOf(SUESSKARTOFFEL));
        // "brö" starts the synonym Brötchen (rank 1) but is inside Semmelbrösel (rank 3).
        List<Long> broe = ids(ok(client.get("/api/ingredients?search=brö")));
        assertThat(broe).first().isEqualTo(SEMMEL);
        assertThat(broe).contains(SEMMELBROESEL);
    }

    @Test
    void eachIngredientAppearsOnceEvenWhenNameAndSynonymsMatch() {
        ApiClient client = client();
        for (String text : List.of("e", "a", "kartoffel", "semmel", "tomate")) {
            List<Long> found = ids(ok(client.get("/api/ingredients?search=" + text)));
            assertThat(found).as(text).doesNotHaveDuplicates();
        }
        Integer total = jdbc.queryForObject("select count(*) from ingredient", Integer.class);
        assertThat(ok(client.get("/api/ingredients"))).hasSize(total);
    }

    @Test
    void synonymsOnlyCountInTheirLanguage() {
        ApiClient english = client().header("Accept-Language", "en");
        assertThat(ok(english.get("/api/ingredients?search=Kartoffeln"))).isEmpty();
        JsonNode eggplant = ok(english.get("/api/ingredients?search=eggplant"));
        assertThat(eggplant).isNotEmpty();
        assertThat(eggplant.get(0).path("id").asLong()).isEqualTo(MELANZANI);
        assertThat(eggplant.get(0).path("name").asString()).isEqualTo("Aubergine");

        ApiClient german = client();
        assertThat(ok(german.get("/api/ingredients?search=eggplant"))).isEmpty();
    }

    // Seed: every synonym in data/seed/ingredients.csv reaches the search.

    @Test
    void everySeedSynonymFindsItsIngredient() throws IOException {
        List<String[]> rows = readSeed();
        String[] header = rows.getFirst();
        assertThat(header).contains("id", "name", "name_en", "synonyms", "synonyms_en");
        int idColumn = List.of(header).indexOf("id");
        int deColumn = List.of(header).indexOf("synonyms");
        int enColumn = List.of(header).indexOf("synonyms_en");
        ApiClient german = client();
        ApiClient english = client().header("Accept-Language", "en");
        Set<String> seen = new HashSet<>();
        int count = 0;
        for (String[] row : rows.subList(1, rows.size())) {
            long id = Long.parseLong(row[idColumn]);
            for (var entry : Map.of(deColumn, german, enColumn, english).entrySet()) {
                String cell = row.length > entry.getKey() ? row[entry.getKey()] : "";
                for (String synonym : cell.split("\\|")) {
                    if (synonym.isBlank()) {
                        continue;
                    }
                    count++;
                    assertThat(synonym)
                            .as("synonym of id %d is trimmed", id)
                            .isEqualTo(synonym.strip());
                    assertThat(seen.add(entry.getKey() + ":" + synonym.toLowerCase()))
                            .as("synonym %s is unique in its language", synonym)
                            .isTrue();
                    assertThat(
                                    ids(
                                            ok(
                                                    entry.getValue()
                                                            .get(
                                                                    "/api/ingredients?search="
                                                                            + URLEncoder.encode(
                                                                                    synonym,
                                                                                    StandardCharsets
                                                                                            .UTF_8)))))
                            .as("search for synonym %s", synonym)
                            .contains(id);
                }
            }
        }
        assertThat(count).as("number of seed synonyms").isGreaterThanOrEqualTo(9);
    }

    /** Minimal CSV reader for the seed: quoted fields with "" escapes, no line breaks in fields. */
    private static List<String[]> readSeed() throws IOException {
        List<String[]> rows = new ArrayList<>();
        try (BufferedReader reader =
                Files.newBufferedReader(INGREDIENTS_CSV, StandardCharsets.UTF_8)) {
            for (String line : reader.lines().toList()) {
                if (line.isBlank()) {
                    continue;
                }
                List<String> fields = new ArrayList<>();
                StringBuilder field = new StringBuilder();
                boolean quoted = false;
                for (int i = 0; i < line.length(); i++) {
                    char c = line.charAt(i);
                    if (quoted && c == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else if (c == '"') {
                        quoted = !quoted;
                    } else if (c == ',' && !quoted) {
                        fields.add(field.toString());
                        field.setLength(0);
                    } else {
                        field.append(c);
                    }
                }
                fields.add(field.toString());
                rows.add(fields.toArray(String[]::new));
            }
        }
        return rows;
    }
}
