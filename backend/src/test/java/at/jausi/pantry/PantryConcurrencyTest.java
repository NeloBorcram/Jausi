package at.jausi.pantry;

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
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * Adding the same ingredient concurrently is idempotent: every request answers 200, one entry
 * results.
 */
@ApiTest
class PantryConcurrencyTest {
    private static final long RICE = 108;
    private static final int REQUESTS = 10;

    @LocalServerPort int port;

    @Test
    void concurrentAddsOfTheSameIngredientAllSucceedAndStoreItOnce() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        client.csrfToken();
        ExecutorService pool = Executors.newFixedThreadPool(REQUESTS);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<ApiResponse>> results = new ArrayList<>();
            for (int i = 0; i < REQUESTS; i++) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return client.put("/api/pantry/" + RICE, null);
                        }));
            }
            start.countDown();
            for (Future<ApiResponse> result : results) {
                ApiResponse response = result.get(30, TimeUnit.SECONDS);
                assertThat(response.status()).as(response.toString()).isEqualTo(200);
            }
        } finally {
            pool.shutdownNow();
        }

        ApiResponse pantry = client.get("/api/pantry");
        assertThat(pantry.status()).as(pantry.toString()).isEqualTo(200);
        int count = 0;
        for (JsonNode item : pantry.json()) {
            if (item.path("ingredientId").asLong() == RICE) {
                count++;
            }
        }
        assertThat(count).as(pantry.toString()).isEqualTo(1);
        assertThat(pantry.json()).hasSize(1);
    }
}
