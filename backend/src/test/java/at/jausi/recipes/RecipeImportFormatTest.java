package at.jausi.recipes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.web.ApiException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class RecipeImportFormatTest {
    private final JsonMapper json = JsonMapper.builder().build();
    private static final String VALID =
            """
            {"schemaVersion":"1.0","name":"Pilzpfanne","language":"de","servings":4,
             "preparationMinutes":35,"ingredients":[{"name":"Champignon","quantity":"250 g"}],
             "steps":["Pilze schneiden.","Pilze braten."]}
            """;

    @Test
    void orderedStepsAndQuantitiesSurviveParsing() {
        var document = RecipeImportFormat.parse(json.readTree(VALID));
        assertThat(document.name()).isEqualTo("Pilzpfanne");
        assertThat(document.servings()).isEqualTo(4);
        assertThat(document.ingredients().getFirst().quantity()).isEqualTo("250 g");
        assertThat(document.steps()).containsExactly("Pilze schneiden.", "Pilze braten.");
    }

    @Test
    void invalidVersionUnknownFieldsAndCoercedNumbersAreRejected() {
        for (String invalid :
                new String[] {
                    VALID.replace("1.0", "2.0"),
                    VALID.replace("\"servings\":4", "\"servings\":\"4\""),
                    VALID.replace("\"servings\":4", "\"accountId\":4"),
                    VALID.replace("\"name\":\"Champignon\"", "\"name\":\"\""),
                    VALID.replace("\"servings\":4", "\"servings\":100")
                }) {
            assertThatThrownBy(() -> RecipeImportFormat.parse(json.readTree(invalid)))
                    .isInstanceOf(ApiException.class);
        }
    }

    @Test
    void rejectsEmptyStepsAndControls() {
        for (String invalid :
                new String[] {
                    VALID.replace("\"Pilze schneiden.\",\"Pilze braten.\"", ""),
                    VALID.replace("Pilze schneiden.", "Pilze\\u0000schneiden."),
                    VALID.replace("Pilzpfanne", "Pilz\\nPfanne")
                }) {
            assertThatThrownBy(() -> RecipeImportFormat.parse(json.readTree(invalid)))
                    .isInstanceOf(ApiException.class);
        }
    }
}
