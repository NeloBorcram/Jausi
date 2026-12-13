package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.create;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import jakarta.persistence.EntityManagerFactory;
import java.util.List;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

/** The archive must not issue one query per recipe (N+1 on the lazy ingredient lines). */
@ApiTest
@TestPropertySource(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
class RecipeArchiveQueryCountTest {
    private static final int RECIPES = 20;
    private static final int MAX_STATEMENTS = 5;

    @LocalServerPort int port;
    @Autowired EntityManagerFactory entityManagerFactory;

    @Test
    void archiveRequestIssuesBoundedNumberOfStatementsRegardlessOfRecipeCount() {
        ApiClient client = TestAccount.register(port).client();
        long reis = ingredientId(client, "Reis");
        long tomate = ingredientId(client, "Tomate");
        for (int i = 0; i < RECIPES; i++) {
            create(
                    client,
                    body(
                            "Rezept %02d".formatted(i),
                            List.of(line(reis, "200 g"), line(tomate, null)),
                            "Kochen."));
        }
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        client.get("/api/session");
        statistics.clear();

        ApiResponse response = client.get("/api/recipes");

        assertThat(response.status()).as(response.toString()).isEqualTo(200);
        assertThat(response.json()).hasSize(RECIPES);
        assertThat(statistics.getPrepareStatementCount())
                .as("SQL statements for one archive request with %d recipes", RECIPES)
                .isLessThanOrEqualTo(MAX_STATEMENTS);
    }
}
