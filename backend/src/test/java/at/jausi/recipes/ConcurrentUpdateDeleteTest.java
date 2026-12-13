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
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * Updating a recipe while it is being deleted answers 404 like a missing recipe, never a server
 * error. The overlap is forced: the test deletes the row in an open transaction, sends the update,
 * waits until the update is blocked by that transaction and only then commits.
 */
@ApiTest
class ConcurrentUpdateDeleteTest {
    @LocalServerPort int port;
    @Autowired DataSource dataSource;

    @Test
    void updateOfNameAndInstructionsOverlappingADeleteAnswers404() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        long rice = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(rice, null)), "Kochen."));

        assertUpdateAnswers404(
                client, id, body("Gemüsereis", List.of(line(rice, null)), "Lange kochen."));
    }

    /** The recipe row itself stays unchanged here, only its ingredient lines are written. */
    @Test
    void updateOfIngredientsOnlyOverlappingADeleteAnswers404() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        long rice = ingredientId(client, "Reis");
        long id = create(client, body("Tomatenreis", List.of(line(rice, null)), "Kochen."));

        assertUpdateAnswers404(
                client, id, body("Tomatenreis", List.of(line(rice, "200 g")), "Kochen."));
    }

    private void assertUpdateAnswers404(ApiClient client, long id, Map<String, Object> update)
            throws Exception {
        client.csrfToken();
        ExecutorService pool = Executors.newSingleThreadExecutor();
        try (Connection deleting = dataSource.getConnection()) {
            deleting.setAutoCommit(false);
            Future<ApiResponse> result;
            try {
                try (PreparedStatement delete =
                        deleting.prepareStatement("delete from recipe where id = ?")) {
                    delete.setLong(1, id);
                    assertThat(delete.executeUpdate()).isEqualTo(1);
                }
                int deletingPid = backendPid(deleting);
                result = pool.submit(() -> client.put("/api/recipes/" + id, update));
                awaitBlockedBy(deletingPid, result);
                deleting.commit();
            } finally {
                deleting.rollback(); // no effect after the commit; releases the lock if something
                // failed before
                deleting.setAutoCommit(true);
            }

            ApiResponse response = result.get(30, TimeUnit.SECONDS);
            assertThat(response.status()).as(response.toString()).isEqualTo(404);
            assertThat(response.json().path("error").path("code").asString())
                    .isEqualTo("NOT_FOUND");
        } finally {
            pool.shutdownNow();
        }
        assertThat(client.get("/api/recipes/" + id).status()).isEqualTo(404);
    }

    private static int backendPid(Connection connection) throws Exception {
        try (Statement statement = connection.createStatement();
                ResultSet row = statement.executeQuery("select pg_backend_pid()")) {
            row.next();
            return row.getInt(1);
        }
    }

    /**
     * Returns once another database session waits for a lock of the given one, or the request has
     * ended.
     */
    private void awaitBlockedBy(int pid, Future<?> request) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        try (Connection observer = dataSource.getConnection();
                PreparedStatement query =
                        observer.prepareStatement(
                                "select count(*) from pg_stat_activity where ? = any(pg_blocking_pids(pid))")) {
            query.setInt(1, pid);
            while (!request.isDone()) {
                try (ResultSet row = query.executeQuery()) {
                    row.next();
                    if (row.getInt(1) > 0) {
                        return;
                    }
                }
                assertThat(System.nanoTime())
                        .as("update never reached the locked row")
                        .isLessThan(deadline);
                Thread.onSpinWait();
            }
        }
    }
}
