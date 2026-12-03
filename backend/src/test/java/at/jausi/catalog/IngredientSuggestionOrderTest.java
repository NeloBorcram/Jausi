package at.jausi.catalog;

import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * GET /api/ingredients?search=: exact name first, then names starting with the text, then names with a
 * later word starting with it, then other names containing it; German alphabetical order within each
 * group; max. 20 for a non-empty search.
 */
@ApiTest
class IngredientSuggestionOrderTest {
    @LocalServerPort int port;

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
        assertThat(names("to")).containsExactly(
            // name starts with "to", German alphabetical order
            "Toastbrot", "Tofu", "Tomate", "Tomatenmark", "Topfen", "Tortilla",
            // a later word starts with "to", alphabetical
            "Getrocknete Tomaten", "Passierte Tomaten",
            // only contain "to", alphabetical
            "Dosentomaten", "Pesto", "Risottoreis", "Süßkartoffel");
    }

    @Test
    void prefixMatchingIgnoresCase() {
        assertThat(names("TO")).containsExactlyElementsOf(names("to"));
        assertThat(names("to").indexOf("Tomate")).isLessThan(names("to").indexOf("Dosentomaten"));
    }

    @Test
    void returnsAtMostTwentySuggestionsForNonEmptySearch() {
        assertThat(names("e")).hasSize(20);
    }
}
