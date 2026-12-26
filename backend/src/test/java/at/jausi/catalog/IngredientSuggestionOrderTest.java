package at.jausi.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

/**
 * GET /api/ingredients?search=: exact name first, then names starting with the text, then names
 * with a later word starting with it, then other names containing it; German alphabetical order
 * within each group; every match is returned (issue #97).
 */
@ApiTest
class IngredientSuggestionOrderTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    private List<String> names(String search) {
        TestAccount account = TestAccount.register(port);
        ApiResponse response = account.client().get("/api/ingredients?search=" + search);
        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        List<String> names = new ArrayList<>();
        for (JsonNode entry : response.json()) {
            names.add(entry.path("name").asString(""));
        }
        return names;
    }

    @Test
    void startOfNameComesBeforeStartOfLaterWordBeforeMereContainsEachGroupAlphabetical() {
        assertThat(names("to"))
                .containsExactly(
                        // name starts with "to", German alphabetical order
                        "Toastbrot",
                        "Tofu",
                        "Tomate",
                        "Tomatenmark",
                        "Topfen",
                        "Tortilla",
                        // a later word starts with "to", alphabetical
                        "Getrocknete Tomaten",
                        "Passierte Tomaten",
                        // only contain "to", alphabetical
                        "Dosentomaten",
                        "Kartoffelstärke",
                        "Pesto",
                        "Räuchertofu",
                        "Risottoreis",
                        "Süßkartoffel");
    }

    @Test
    void prefixMatchingIgnoresCase() {
        assertThat(names("TO")).containsExactlyElementsOf(names("to"));
        assertThat(names("to").indexOf("Tomate")).isLessThan(names("to").indexOf("Dosentomaten"));
    }

    @Test
    void returnsEveryMatchOfASearchWithMoreThanTwentyHits() {
        // A synonym counts when it or one of its words starts with the text (issue #197).
        List<String> expected =
                jdbc.queryForList(
                        """
                        select name from ingredient i
                        where lower(name) like '%e%'
                           or exists (select 1 from ingredient_synonym s
                                      where s.ingredient_id = i.id and s.language = 'de'
                                        and (lower(s.term) like 'e%' or lower(s.term) like '% e%'))
                        """,
                        String.class);
        assertThat(expected).hasSizeGreaterThan(20);

        assertThat(names("e")).containsExactlyInAnyOrderElementsOf(expected);
    }
}
