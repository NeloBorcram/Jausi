package at.jausi.devdata;

import at.jausi.recipes.Recipe;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Creates a demo account with Christmas recipes and a pantry for the local Docker start (compose
 * profile "demo", Spring profile "demo"). Synthetic data only. It never runs together with the
 * profile "azure" (see {@link DemoNotInProduction}). Idempotent: an existing demo account is left
 * as it is.
 */
@Component
@Profile("demo & !azure")
class DemoDataLoader implements ApplicationRunner {
    static final String DEMO_EMAIL = "demo@jausi.invalid";

    /** Valid only on a local machine; also named in the README. */
    static final String DEMO_PASSWORD = "demo-passwort-2026";

    private static final Logger LOG = LoggerFactory.getLogger(DemoDataLoader.class);

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final ApplicationContext context;
    private final boolean exitAfterLoad;
    private final TransactionTemplate transaction;

    DemoDataLoader(
            TransactionTemplate transaction,
            JdbcTemplate jdbc,
            PasswordEncoder passwordEncoder,
            ApplicationContext context,
            @Value("${jausi.demo.exit-after-load:false}") boolean exitAfterLoad) {
        this.transaction = transaction;
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.context = context;
        this.exitAfterLoad = exitAfterLoad;
    }

    /** Loads the demo data once; in the one-shot container of compose it then ends the process. */
    @Override
    public void run(ApplicationArguments args) throws IOException {
        transaction.executeWithoutResult(status -> {
            try {
                load();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        });
        if (exitAfterLoad) {
            System.exit(SpringApplication.exit(context));
        }
    }

    private void load() throws IOException {
        Integer existing =
                jdbc.queryForObject(
                        "select count(*) from account where email = ?", Integer.class, DEMO_EMAIL);
        if (existing != null && existing > 0) {
            return;
        }
        Long accountId =
                jdbc.queryForObject(
                        "insert into account (email, password_hash) values (?, ?) returning id",
                        Long.class,
                        DEMO_EMAIL,
                        passwordEncoder.encode(DEMO_PASSWORD));
        Map<String, Long> recipeIds = new HashMap<>();
        for (Map<String, String> recipe : read("recipes.csv")) {
            String name = recipe.get("name").strip();
            Long id =
                    jdbc.queryForObject(
                            "insert into recipe (account_id, name, normalized_name, instructions,"
                                    + " servings, preparation_minutes) values (?, ?, ?, ?, ?, ?)"
                                    + " returning id",
                            Long.class,
                            accountId,
                            name,
                            Recipe.normalize(name),
                            recipe.get("instructions"),
                            Integer.valueOf(recipe.get("servings")),
                            Integer.valueOf(recipe.get("minutes")));
            recipeIds.put(name, id);
        }
        for (Map<String, String> row : read("recipe-ingredients.csv")) {
            String quantity = row.get("quantity");
            jdbc.update(
                    "insert into recipe_ingredient (recipe_id, ingredient_id, quantity) values (?,"
                            + " ?, ?)",
                    recipeIds.get(row.get("recipe")),
                    ingredientId(row.get("ingredient")),
                    quantity == null || quantity.isBlank() ? null : quantity);
        }
        for (Map<String, String> row : read("pantry.csv")) {
            jdbc.update(
                    "insert into pantry_item (account_id, ingredient_id) values (?, ?)",
                    accountId,
                    ingredientId(row.get("ingredient")));
        }
        LOG.info("Demo account {} created with {} recipes", DEMO_EMAIL, recipeIds.size());
    }

    private Long ingredientId(String name) {
        return jdbc.queryForObject(
                "select id from ingredient where lower(btrim(name)) = lower(btrim(?))",
                Long.class,
                name);
    }

    private static List<Map<String, String>> read(String file) throws IOException {
        String text;
        try (InputStream in = new ClassPathResource("demo/" + file).getInputStream()) {
            text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
        List<List<String>> rows = TestDataLoader.parseCsv(text);
        List<String> header = rows.getFirst();
        List<Map<String, String>> records = new ArrayList<>();
        for (List<String> row : rows.subList(1, rows.size())) {
            Map<String, String> record = new HashMap<>();
            for (int i = 0; i < header.size(); i++) {
                record.put(header.get(i), i < row.size() ? row.get(i) : null);
            }
            records.add(record);
        }
        return records;
    }
}
