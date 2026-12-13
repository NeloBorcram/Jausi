package at.jausi.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import at.jausi.TestcontainersConfiguration;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/**
 * NFR-07: ingredient suggestions (GET /api/ingredients?search=) answer within one second with the
 * full migrated catalog. Measures the server side only (request handling and database query), not
 * network or rendering on a test device.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class IngredientSuggestionPerformanceTest {
    private static final long LIMIT_MILLIS = 1000;
    private static final List<String> PREFIXES =
            List.of(
                    "r", "to", "zw", "kar", "ei", "mi", "bu", "ka", "pa", "ze", "sa", "ho", "kn",
                    "gu", "re", "ne", "ba", "fl", "zi", "ol");

    @Autowired MockMvc mvc;

    private long searchMillis(String text) throws Exception {
        long start = System.nanoTime();
        mvc.perform(get("/api/ingredients").param("search", text).with(user("lena@example.org")))
                .andExpect(status().isOk());
        return (System.nanoTime() - start) / 1_000_000;
    }

    @Test
    void suggestionsAnswerWithinOneSecondForTypicalPrefixes() throws Exception {
        searchMillis("r"); // warm-up: connection pool, JIT, query plan

        List<Long> durations = new ArrayList<>();
        for (String prefix : PREFIXES) {
            long millis = searchMillis(prefix);
            durations.add(millis);
            assertThat(millis).as("search \"%s\"", prefix).isLessThanOrEqualTo(LIMIT_MILLIS);
        }

        List<Long> sorted = durations.stream().sorted().toList();
        long median = sorted.get(sorted.size() / 2);
        long max = sorted.get(sorted.size() - 1);
        System.out.printf(
                "NFR-07 suggestions, %d prefixes, server side: median %d ms, max %d ms%n",
                PREFIXES.size(), median, max);
    }
}
