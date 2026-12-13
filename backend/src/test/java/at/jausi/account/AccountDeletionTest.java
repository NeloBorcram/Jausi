package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.recipes.Recipe;
import at.jausi.recipes.RecipeRepository;
import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/** US-26 AK 1 and AK 3, backend part: DELETE /api/account (issue #26). */
@ApiTest
class AccountDeletionTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;
    @Autowired RecipeRepository recipes;

    @Test
    void deletingWithCorrectPasswordRemovesAccountDataAndAllSessions() {
        TestAccount account = TestAccount.register(port);
        ApiClient secondDevice = account.loginOnNewDevice(port);
        Long id = accounts.findByEmail(account.email()).orElseThrow().getId();
        jdbc.update("insert into pantry_item (account_id, ingredient_id) values (?, 1)", id);
        Recipe recipe = new Recipe(id, "Tomatenreis", "Kochen.");
        recipe.addIngredient(1L, null);
        Long recipeId = recipes.saveAndFlush(recipe).getId();

        ApiResponse response =
                account.client().delete("/api/account", Map.of("password", account.password()));

        assertThat(response.status()).as(response.toString()).isEqualTo(204);
        assertThat(accounts.findById(id)).isEmpty();
        assertThat(count("select count(*) from pantry_item where account_id = ?", id)).isZero();
        assertThat(count("select count(*) from recipe where account_id = ?", id)).isZero();
        assertThat(count("select count(*) from recipe_ingredient where recipe_id = ?", recipeId))
                .isZero();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from spring_session where principal_name = ?",
                                Long.class,
                                account.email()))
                .as("all sessions of the account removed")
                .isZero();

        ApiResponse ownDevice = account.client().get("/api/session");
        ApiResponse otherDevice = secondDevice.get("/api/session");
        assertThat(ownDevice.status()).isEqualTo(401);
        assertThat(otherDevice.status()).as("second session of the deleted account").isEqualTo(401);
        assertThat(otherDevice.errorCode()).isEqualTo("UNAUTHENTICATED");

        ApiResponse login =
                new ApiClient(port)
                        .post("/api/session", credentials(account.email(), account.password()));
        assertThat(login.status()).as("login after deletion").isEqualTo(401);
        assertThat(login.errorCode()).isEqualTo("LOGIN_FAILED");
    }

    @Test
    void deletingWithWrongPasswordKeepsAccountAndSession() {
        TestAccount account = TestAccount.register(port);

        ApiResponse response =
                account.client().delete("/api/account", Map.of("password", "wrong-password"));

        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        assertThat(response.hasFieldError("password", "WRONG_PASSWORD"))
                .as(response.toString())
                .isTrue();
        assertThat(accounts.findByEmail(account.email())).isPresent();
        assertThat(account.client().get("/api/session").status()).isEqualTo(200);
    }

    @Test
    void deletingWithoutLoginIsUnauthenticated() {
        ApiResponse response =
                new ApiClient(port).delete("/api/account", Map.of("password", "whatever1"));

        assertThat(response.status()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void deletingWithoutCsrfTokenIsForbiddenAndKeepsAccount() {
        TestAccount account = TestAccount.register(port);

        ApiResponse response =
                account.client()
                        .send(
                                "DELETE",
                                "/api/account",
                                Map.of("password", account.password()),
                                false);

        assertThat(response.status()).isEqualTo(403);
        assertThat(response.errorCode()).isEqualTo("FORBIDDEN");
        assertThat(accounts.findByEmail(account.email())).isPresent();
    }

    @Test
    void deletingOneAccountKeepsOtherAccounts() {
        TestAccount deleted = TestAccount.register(port);
        TestAccount kept = TestAccount.register(port);

        assertThat(
                        deleted.client()
                                .delete("/api/account", Map.of("password", deleted.password()))
                                .status())
                .isEqualTo(204);

        assertThat(accounts.findByEmail(kept.email())).isPresent();
        assertThat(kept.client().get("/api/session").status()).isEqualTo(200);
    }

    private long count(String sql, Long id) {
        return jdbc.queryForObject(sql, Long.class, id);
    }
}
