package at.jausi.recipes;

import static at.jausi.recipes.RecipeApi.body;
import static at.jausi.recipes.RecipeApi.ingredientId;
import static at.jausi.recipes.RecipeApi.line;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

/** Acceptance contract for private, repeatable example-recipe copying (#616). */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class StarterCopyAcceptanceTest {
    @LocalServerPort int port;

    private static final String COPY = "/api/recipes/starter/egg-broccoli-rice";
    private static final String PREF = "/api/account/starter-copy-preference";

    @Test
    void privateCopyIsIdempotentAndRetainsPersonalEdits() {
        var owner = TestAccount.register(port);
        ApiClient client = owner.client();
        var other = TestAccount.register(port).client();
        var rice = ingredientId(client, "Reis");
        var source = body("Beispiel", List.of(line(rice, "150 g")), "Reis kochen.");
        assertThat(client.get(COPY).status()).isEqualTo(404);
        var created = client.put(COPY, source);
        assertThat(created.status()).isEqualTo(200);
        assertThat(created.headers().firstValue("cache-control")).hasValue("no-store");
        long id = created.json().path("id").asLong();
        assertThat(id).isPositive();
        assertThat(owner.loginOnNewDevice(port).get(COPY).json()).isEqualTo(created.json());
        assertThat(other.get(COPY).status()).isEqualTo(404);

        var personal =
                body("Meine Version", List.of(line(rice, "200 g")), "Persönliche Zubereitung.");
        assertThat(client.put("/api/recipes/" + id, personal).status()).isEqualTo(200);
        var repeated = client.put(COPY, source);
        assertThat(repeated.status()).isEqualTo(200);
        assertThat(repeated.json().path("id").asLong()).isEqualTo(id);
        assertThat(repeated.json().path("name").asString()).isEqualTo("Meine Version");
        assertThat(client.get("/api/recipes").json()).hasSize(1);

        var otherCopy = other.put(COPY, source);
        assertThat(otherCopy.status()).isEqualTo(200);
        assertThat(otherCopy.json().path("id").asLong()).isNotEqualTo(id);
        assertThat(otherCopy.json().path("name").asString()).isEqualTo("Beispiel");

        assertThat(client.delete("/api/recipes/" + id).status()).isEqualTo(204);
        assertThat(client.get(COPY).status()).isEqualTo(404);
        var copiedAgain = client.put(COPY, source);
        assertThat(copiedAgain.status()).isEqualTo(200);
        assertThat(copiedAgain.json().path("id").asLong()).isNotEqualTo(id);
    }

    @Test
    void simultaneousImportsKeepTheUnrelatedRecipeAndOnePrivateCopy() throws Exception {
        var owner = TestAccount.register(port);
        var firstClient = owner.client();
        var secondClient = owner.loginOnNewDevice(port);
        var source =
                body(
                        "Beispiel",
                        List.of(line(ingredientId(firstClient, "Reis"), "150 g")),
                        "Reis kochen.");
        long unrelated = RecipeApi.create(firstClient, source);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first =
                    pool.submit(
                            () -> {
                                start.await();
                                return firstClient.put(COPY, source);
                            });
            var second =
                    pool.submit(
                            () -> {
                                start.await();
                                return secondClient.put(COPY, source);
                            });
            start.countDown();
            var a = first.get(30, TimeUnit.SECONDS);
            var b = second.get(30, TimeUnit.SECONDS);
            assertThat(a.status()).isEqualTo(200);
            assertThat(b.status()).isEqualTo(200);
            assertThat(a.json().path("id").asLong()).isNotEqualTo(unrelated);
            assertThat(b.json().path("id").asLong()).isEqualTo(a.json().path("id").asLong());
            assertThat(a.json().path("name").asString()).isEqualTo("Beispiel (2)");
            assertThat(firstClient.get("/api/recipes/" + unrelated).json().path("name").asString())
                    .isEqualTo("Beispiel");
            assertThat(RecipeApi.recipeNames(firstClient.get("/api/recipes").json()))
                    .containsExactlyInAnyOrder("Beispiel", "Beispiel (2)");
        }
    }

    @Test
    void preferenceDefaultsToAskAndIsPersistedPerAccount() {
        var owner = TestAccount.register(port);
        var other = TestAccount.register(port);
        var initial = owner.client().get(PREF);
        assertThat(initial.headers().firstValue("cache-control")).hasValue("no-store");
        assertThat(initial.json().path("mode").asString()).isEqualTo("ASK");
        assertThat(owner.client().put(PREF, Map.of("mode", "ALWAYS")).status()).isEqualTo(200);
        assertThat(owner.loginOnNewDevice(port).get(PREF).json().path("mode").asString())
                .isEqualTo("ALWAYS");
        assertThat(other.client().get(PREF).json().path("mode").asString()).isEqualTo("ASK");
        assertThat(owner.client().put(PREF, Map.of("mode", "invalid")).status()).isEqualTo(400);
        assertThat(owner.client().get(PREF).json().path("mode").asString()).isEqualTo("ALWAYS");
        assertThat(owner.client().send("PUT", PREF, Map.of("mode", "NEVER"), false).status())
                .isEqualTo(403);
        assertThat(new ApiClient(port).get(PREF).status()).isEqualTo(401);
    }
}
