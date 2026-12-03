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

/** GET /api/ingredients?search=: matches at the start of the name or of a word first, then alphabetical; max. 20. */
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
    void startOfNameOrWordComesBeforeMereContainsEachGroupAlphabetical() {
        assertThat(names("to")).containsExactly(
            // name or a word starts with "to", German alphabetical order
            "Getrocknete Tomaten", "Passierte Tomaten", "Toastbrot", "Tofu", "Tomate",
            "Tomatenmark", "Topfen", "Tortilla",
            // only contain "to", alphabetical
            "Dosentomaten", "Pesto", "Risottoreis", "Süßkartoffel");
    }

    @Test
    void prefixMatchingIgnoresCase() {
        assertThat(names("TO")).containsExactlyElementsOf(names("to"));
        assertThat(names("to").indexOf("Tomate")).isLessThan(names("to").indexOf("Dosentomaten"));
    }

    @Test
    void returnsAtMostTwentySuggestions() {
        assertThat(names("e")).hasSize(20);
        assertThat(names("")).hasSize(20);
    }
}
