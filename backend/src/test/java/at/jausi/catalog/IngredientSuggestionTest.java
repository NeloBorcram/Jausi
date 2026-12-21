package at.jausi.catalog;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import at.jausi.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * US-13 (issue #4): GET /api/ingredients?search= per api/openapi.yaml, against the real catalog.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class IngredientSuggestionTest {
    /** Catalog size from data/seed/ingredients.csv (V2 migration). */
    private static final int CATALOG_SIZE = 227;

    /** "Eis" is not in the catalog; AK 3 adds it as a test row and removes it again. */
    private static final long EIS_ID = 900_101L;

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    private ResultActions search(String text) throws Exception {
        var request = get("/api/ingredients").with(user("lena@example.org"));
        if (text != null) {
            request.param("search", text);
        }
        return mvc.perform(request);
    }

    @Test
    void ak1SuggestsIngredientsContainingTheTextIgnoringCase() throws Exception {
        search("RE")
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"))
                .andExpect(jsonPath("$[*].name", hasItem("Reis")))
                .andExpect(jsonPath("$[*].name", not(hasItem("Paprika"))))
                .andExpect(jsonPath("$[?(@.name == 'Reis')].id", contains(108)));
    }

    @Test
    void ak3SortsAllMatchesAlphabetically() throws Exception {
        jdbc.update(
                "insert into ingredient (id, name, name_en) values (?, 'Eis', 'Ice cream')",
                EIS_ID);
        try {
            search("eis")
                    .andExpect(status().isOk())
                    .andExpect(
                            jsonPath(
                                    "$[*].name",
                                    contains(
                                            "Eis",
                                            "Eisbergsalat",
                                            "Hühnerfleisch",
                                            "Kalbfleisch",
                                            "Lammfleisch",
                                            "Preiselbeeren",
                                            "Putenfleisch",
                                            "Reis",
                                            "Reisnudeln",
                                            "Rindfleisch",
                                            "Risottoreis",
                                            "Schweinefleisch",
                                            "Speisestärke")))
                    .andExpect(jsonPath("$[0].id").value(EIS_ID));
        } finally {
            jdbc.update("delete from ingredient where id = ?", EIS_ID);
        }
    }

    /**
     * Ranking: exact name, then names starting with the text, then names with a later word starting
     * with it, then other names containing it; German order within each tier.
     */
    @Test
    void ranksNameStartsBeforeLaterWordStartsBeforeOtherMatches() throws Exception {
        search("tom")
                .andExpect(status().isOk())
                .andExpect(
                        jsonPath(
                                "$[*].name",
                                contains(
                                        "Tomate",
                                        "Tomatenmark",
                                        "Getrocknete Tomaten",
                                        "Passierte Tomaten",
                                        "Dosentomaten")))
                .andExpect(jsonPath("$[0].id").value(1));
    }

    @Test
    void ranksTheExactNameFirstIgnoringCase() throws Exception {
        search("TOMATE")
                .andExpect(status().isOk())
                .andExpect(
                        jsonPath(
                                "$[*].name",
                                contains(
                                        "Tomate",
                                        "Tomatenmark",
                                        "Getrocknete Tomaten",
                                        "Passierte Tomaten",
                                        "Dosentomaten")))
                .andExpect(jsonPath("$[0].id").value(1));
    }

    @Test
    void ranksANameStartBeforeLaterWordStartsOfTheSameText() throws Exception {
        search("tomaten")
                .andExpect(status().isOk())
                .andExpect(
                        jsonPath(
                                "$[*].name",
                                contains(
                                        "Tomatenmark",
                                        "Getrocknete Tomaten",
                                        "Passierte Tomaten",
                                        "Dosentomaten")));
    }

    @Test
    void returnsIdAndNameOfEachIngredient() throws Exception {
        search("Paprikapulver")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(188))
                .andExpect(jsonPath("$[0].name").value("Paprikapulver"));
    }

    @Test
    void withoutSearchTextReturnsTheWholeCatalogAlphabetically() throws Exception {
        search(null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(CATALOG_SIZE)))
                .andExpect(jsonPath("$[0].name").value("Ahornsirup"));
    }

    @Test
    void withEmptySearchTextReturnsTheWholeCatalog() throws Exception {
        search("").andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(CATALOG_SIZE)));
    }

    @Test
    void ak4WithoutMatchReturnsAnEmptyList() throws Exception {
        search("Xyz").andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void requiresASession() throws Exception {
        mvc.perform(get("/api/ingredients").param("search", "eis"))
                .andExpect(status().isUnauthorized());
    }
}
