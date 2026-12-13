package at.jausi.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * Hint for suggestions found through a synonym (follow-up of #197): a result carries the optional
 * field {@code matchedSynonym} only when it was found through a synonym and its catalog name does
 * not contain the search text. In every other case the field is absent (not null). With several
 * fitting synonyms the best ranked one is named: exact, then starting with the text, then a later
 * word starting with it; on a tie the first of the ingredient's synonyms in the seed order.
 *
 * <p>Seed (data/seed/ingredients.csv): 77 Topfen / Quark, synonym Quark (de); 2 Erdäpfel, synonyms
 * Kartoffeln|Kartoffel; 97 Faschiertes, synonyms Hackfleisch|Hack; 29 Rote Rüben, synonym Rote
 * Bete; 11 Melanzani / Aubergine, synonyms Aubergine (de) and Eggplant (en).
 */
@ApiTest
class IngredientMatchedSynonymTest {
    private static final long ERDAEPFEL = 2;
    private static final long ROTE_RUEBEN = 29;
    private static final long TOPFEN = 77;
    private static final long FASCHIERTES = 97;
    private static final long MELANZANI = 11;

    @LocalServerPort int port;

    private ApiClient german() {
        return TestAccount.register(port).client();
    }

    private ApiClient english() {
        return german().header("Accept-Language", "en");
    }

    private static JsonNode search(ApiClient client, String text) {
        ApiResponse response =
                client.get(
                        "/api/ingredients?search="
                                + URLEncoder.encode(text, StandardCharsets.UTF_8));
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        return response.json();
    }

    private static JsonNode item(JsonNode items, long id) {
        for (JsonNode item : items) {
            if (item.path("id").asLong() == id) {
                return item;
            }
        }
        throw new AssertionError("ingredient " + id + " not in " + items);
    }

    /**
     * The synonym named for the ingredient, or null when the field is absent (it must never be JSON
     * null).
     */
    private static String hint(JsonNode items, long id) {
        JsonNode item = item(items, id);
        if (!item.has("matchedSynonym")) {
            return null;
        }
        assertThat(item.get("matchedSynonym").isString())
                .as("matchedSynonym is a string: " + item)
                .isTrue();
        return item.get("matchedSynonym").asString();
    }

    @Test
    void synonymHitNamesTheSynonymBesideTheCatalogName() {
        JsonNode found = search(german(), "Quark");
        assertThat(item(found, TOPFEN).path("name").asString()).isEqualTo("Topfen");
        assertThat(hint(found, TOPFEN)).isEqualTo("Quark");
    }

    @Test
    void synonymIsNamedInCatalogSpellingNotAsTyped() {
        assertThat(hint(search(german(), "QUARK"), TOPFEN)).isEqualTo("Quark");
        assertThat(hint(search(german(), "erdä"), ERDAEPFEL)).isNull();
        assertThat(hint(search(german(), "kartoffeln"), ERDAEPFEL)).isEqualTo("Kartoffeln");
        assertThat(hint(search(german(), "AUBERG"), MELANZANI)).isEqualTo("Aubergine");
    }

    @Test
    void synonymWithLaterWordStartCountsToo() {
        assertThat(hint(search(german(), "Bete"), ROTE_RUEBEN)).isEqualTo("Rote Bete");
    }

    @Test
    void englishSynonymHitNamesTheEnglishSynonym() {
        JsonNode found = search(english(), "Eggplant");
        assertThat(item(found, MELANZANI).path("name").asString()).isEqualTo("Aubergine");
        assertThat(hint(found, MELANZANI)).isEqualTo("Eggplant");
    }

    @Test
    void nameHitHasNoHint() {
        JsonNode found = search(german(), "Topfen");
        assertThat(hint(found, TOPFEN)).isNull();
        assertThat(hint(search(german(), "Tomat"), 1)).isNull();
        assertThat(hint(search(german(), "Kartoffel"), 32))
                .as("Süßkartoffel contains the text")
                .isNull();
    }

    @Test
    void hitThroughNameAndSynonymHasNoHint() {
        // "Rote" is in the name Rote Rüben and starts the synonym Rote Bete: the name already shows
        // why.
        assertThat(hint(search(german(), "Rote"), ROTE_RUEBEN)).isNull();
        // English name Aubergine contains the text, although Eggplant is also a synonym of the
        // ingredient.
        assertThat(hint(search(english(), "Aubergine"), MELANZANI)).isNull();
        // Name Schlagobers contains "schlag" and the synonym Schlagsahne starts with it.
        assertThat(hint(search(german(), "schlag"), 74)).isNull();
    }

    @Test
    void emptySearchHasNoHintAndNoField() {
        for (String path :
                new String[] {
                    "/api/ingredients", "/api/ingredients?search=", "/api/ingredients?search=%20"
                }) {
            JsonNode all = german().get(path).json();
            assertThat(all).as(path).isNotEmpty();
            for (JsonNode item : all) {
                assertThat(item.has("matchedSynonym")).as(path + " " + item).isFalse();
            }
        }
    }

    @Test
    void severalFittingSynonymsNameTheBestRankedOne() {
        // Exact beats starting with: "Hack" is the second listed synonym but matches exactly.
        assertThat(hint(search(german(), "Hack"), FASCHIERTES)).isEqualTo("Hack");
        assertThat(hint(search(german(), "Hackfl"), FASCHIERTES)).isEqualTo("Hackfleisch");
        // Exact "Kartoffel" beats "Kartoffeln" although Kartoffeln is listed first.
        assertThat(hint(search(german(), "Kartoffel"), ERDAEPFEL)).isEqualTo("Kartoffel");
        // Same rank (both start with the text): the first synonym of the seed order.
        assertThat(hint(search(german(), "Hac"), FASCHIERTES)).isEqualTo("Hackfleisch");
    }

    @Test
    void hintFollowsTheLanguageOfTheRequest() {
        // German "Quark" is a synonym; English "Quark" is the catalog name itself.
        assertThat(hint(search(german(), "Quark"), TOPFEN)).isEqualTo("Quark");
        assertThat(hint(search(english(), "Quark"), TOPFEN)).isNull();
        // The German synonym does not find (or name) anything in English and vice versa.
        assertThat(search(english(), "Hackfleisch")).isEmpty();
        assertThat(search(german(), "Eggplant")).isEmpty();
        assertThat(hint(search(english(), "Ground meat"), FASCHIERTES)).isEqualTo("Ground meat");
    }

    @Test
    void everyResultOfASynonymSearchStillHasIdAndName() {
        for (JsonNode item : search(german(), "Kartoff")) {
            assertThat(item.has("id")).isTrue();
            assertThat(item.path("name").asString()).isNotBlank();
            assertThat(item.size())
                    .as("id, name and at most matchedSynonym: " + item)
                    .isLessThanOrEqualTo(3);
        }
    }
}
