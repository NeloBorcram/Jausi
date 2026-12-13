package at.jausi.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.TestcontainersConfiguration;
import at.jausi.account.Account;
import at.jausi.account.AccountRepository;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientRepository;
import at.jausi.pantry.PantryItem;
import at.jausi.pantry.PantryItemRepository;
import at.jausi.recipes.Recipe;
import at.jausi.recipes.RecipeRepository;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/** Schema and catalog per docs/datenmodell.md, checked against real PostgreSQL (issue #16). */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class PersistenceTest {
    private static final Path INGREDIENTS_CSV = Path.of("..", "data", "seed", "ingredients.csv");

    @Autowired Flyway flyway;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;
    @Autowired IngredientRepository ingredients;
    @Autowired PantryItemRepository pantry;
    @Autowired RecipeRepository recipes;

    @Test
    void migrationsV1AndV2AreApplied() {
        var applied = flyway.info().applied();
        assertThat(applied).extracting(info -> info.getVersion().getVersion()).contains("1", "2");
        assertThat(applied)
                .allMatch(info -> info.getState().isApplied() && !info.getState().isFailed());
        assertThat(
                        jdbc.queryForList(
                                "select table_name from information_schema.tables where table_schema = 'public'",
                                String.class))
                .contains(
                        "account",
                        "ingredient",
                        "pantry_item",
                        "recipe",
                        "recipe_ingredient",
                        "spring_session",
                        "spring_session_attributes");
    }

    @Test
    void catalogIsFullyLoaded() throws IOException {
        List<String> lines =
                Files.readAllLines(INGREDIENTS_CSV, StandardCharsets.UTF_8).stream()
                        .filter(line -> !line.isBlank())
                        .toList();
        long expected = lines.size() - 1;

        assertThat(ingredients.count()).isEqualTo(expected);
        assertThat(ingredients.findById(1L)).map(Ingredient::getName).contains("Tomate");
        assertThat(ingredients.findAllSortedByName()).hasSize((int) expected);
    }

    @Test
    void ingredientNameIsUniqueIgnoringCaseAndSurroundingWhitespace() {
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into ingredient (id, name, name_en) values (900001, 'TOMATE', 'Duplicate tomato 1')"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() ->
                        jdbc.update(
                                "insert into ingredient (id, name, name_en) values (900002, ' Tomate ', 'Duplicate tomato 2')"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void recipeNameIsUniquePerAccount() {
        Account first = accounts.save(new Account(newEmail(), "hash"));
        Account second = accounts.save(new Account(newEmail(), "hash"));
        recipes.saveAndFlush(recipe(first, "Gulasch"));

        assertThatThrownBy(() -> recipes.saveAndFlush(recipe(first, "  gULASCH ")))
                .isInstanceOf(DataIntegrityViolationException.class);
        Recipe sameNameOtherAccount = recipes.saveAndFlush(recipe(second, "Gulasch"));

        assertThat(sameNameOtherAccount.getId()).isNotNull();
        assertThat(recipes.findByAccountId(first.getId()))
                .extracting(Recipe::getNormalizedName)
                .containsExactly("gulasch");
    }

    @Test
    void deletingAccountRemovesPantryRecipesAndRecipeIngredientsButKeepsCatalog() {
        Account account = accounts.save(new Account(newEmail(), "hash"));
        pantry.save(new PantryItem(account.getId(), 1L));
        pantry.save(new PantryItem(account.getId(), 2L));
        Recipe recipe = recipe(account, "Erdäpfelsalat");
        recipe.addIngredient(2L, "500 g");
        recipe.addIngredient(3L, null);
        Long recipeId = recipes.saveAndFlush(recipe).getId();
        long catalogBefore = ingredients.count();
        assertThat(count("recipe_ingredient", "recipe_id", recipeId)).isEqualTo(2);

        accounts.deleteById(account.getId());

        assertThat(accounts.findById(account.getId())).isEmpty();
        assertThat(count("pantry_item", "account_id", account.getId())).isZero();
        assertThat(count("recipe", "account_id", account.getId())).isZero();
        assertThat(count("recipe_ingredient", "recipe_id", recipeId)).isZero();
        assertThat(ingredients.count()).isEqualTo(catalogBefore);
    }

    @Test
    void ingredientInUseCannotBeDeleted() {
        Account account = accounts.save(new Account(newEmail(), "hash"));
        pantry.save(new PantryItem(account.getId(), 5L));

        assertThatThrownBy(() -> jdbc.update("delete from ingredient where id = 5"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void testDataIsNotLoadedWithoutProfileDev() {
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from recipe where name = 'Kaiserschmarrn'",
                                Long.class))
                .isZero();
    }

    private Recipe recipe(Account account, String name) {
        return new Recipe(account.getId(), name, "Instructions");
    }

    private long count(String table, String column, Long value) {
        return jdbc.queryForObject(
                "select count(*) from " + table + " where " + column + " = ?", Long.class, value);
    }

    private static String newEmail() {
        return UUID.randomUUID() + "@test.invalid";
    }
}
