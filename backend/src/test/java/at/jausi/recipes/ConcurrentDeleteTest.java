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
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/** Deleting the same pantry item or recipe concurrently never ends in a server error. */
@ApiTest
class ConcurrentDeleteTest {
    private static final long RICE = 108;
    private static final int REQUESTS = 10;

    @LocalServerPort int port;

    @Test
    void concurrentPantryDeletesOfTheSameItemAllAnswer204() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        assertThat(client.put("/api/pantry/" + RICE, null).status()).isEqualTo(200);

        List<ApiResponse> responses = runConcurrently(() -> client.delete("/api/pantry/" + RICE));

        for (ApiResponse response : responses) {
            assertThat(response.status()).as(response.toString()).isEqualTo(204);
        }
        assertThat(client.get("/api/pantry").json()).isEmpty();
    }

    @Test
    void concurrentRecipeDeletesOfTheSameRecipeAnswer204Or404() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        long id =
                create(
                        client,
                        body(
                                "Tomatenreis",
                                List.of(line(ingredientId(client, "Reis"), null)),
                                "Kochen."));

        List<ApiResponse> responses = runConcurrently(() -> client.delete("/api/recipes/" + id));

        for (ApiResponse response : responses) {
            assertThat(response.status()).as(response.toString()).isIn(204, 404);
        }
        assertThat(responses).anyMatch(response -> response.status() == 204);
        assertThat(client.get("/api/recipes/" + id).status()).isEqualTo(404);
    }

    private List<ApiResponse> runConcurrently(Supplier<ApiResponse> request) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(REQUESTS);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<ApiResponse>> results = new ArrayList<>();
            for (int i = 0; i < REQUESTS; i++) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return request.get();
                        }));
            }
            start.countDown();
            List<ApiResponse> responses = new ArrayList<>();
            for (Future<ApiResponse> result : results) {
                responses.add(result.get(30, TimeUnit.SECONDS));
            }
            return responses;
        } finally {
            pool.shutdownNow();
        }
    }
}
