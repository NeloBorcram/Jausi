package at.jausi.devdata;

import at.jausi.recipes.Recipe;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loads the test data from data/test in profile dev (test account with ID 1). Writes across modules
 * on purpose; never active in production. Profile demo does the same for a hosted demo and gives
 * the account a sign-in password from jausi.test-data.password (still locked if it is blank).
 */
@Component
@Profile({"dev", "demo"})
class TestDataLoader implements ApplicationRunner {
    static final long TEST_ACCOUNT_ID = 1L;

    /** Not a valid BCrypt hash: nobody can sign in with the test account. */
    private static final String LOCKED_HASH = "{bcrypt}locked";

    private static final Logger LOG = LoggerFactory.getLogger(TestDataLoader.class);

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final String email;
    private final String password;
    private final Path directory;

    TestDataLoader(
            JdbcTemplate jdbc,
            PasswordEncoder passwordEncoder,
            @Value("${jausi.test-data.path:../data/test}") String configured,
            @Value("${jausi.test-data.email:test-account@jausi.invalid}") String email,
            @Value("${jausi.test-data.password:}") String password) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.email = email;
        this.password = password;
        this.directory = resolveDirectory(configured, Path.of("").toAbsolutePath());
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws IOException {
        Integer existing =
                jdbc.queryForObject(
                        "select count(*) from account where id = ?",
                        Integer.class,
                        TEST_ACCOUNT_ID);
        if (existing != null && existing > 0) {
            return;
        }
        jdbc.update(
                "insert into account (id, email, password_hash) values (?, ?, ?)",
                TEST_ACCOUNT_ID,
                email,
                password.isBlank() ? LOCKED_HASH : passwordEncoder.encode(password));
        for (Map<String, String> recipe : read("recipes.csv")) {
            String name = recipe.get("name").strip();
            jdbc.update(
                    "insert into recipe (id, account_id, name, normalized_name, instructions) values (?, ?, ?, ?, ?)",
                    Long.valueOf(recipe.get("id")),
                    Long.valueOf(recipe.get("accountId")),
                    name,
                    Recipe.normalize(name),
                    recipe.get("instructions"));
        }
        for (Map<String, String> ingredient : read("recipe-ingredients.csv")) {
            String quantity = ingredient.get("quantity");
            jdbc.update(
                    "insert into recipe_ingredient (recipe_id, ingredient_id, quantity) values (?, ?, ?)",
                    Long.valueOf(ingredient.get("recipeId")),
                    Long.valueOf(ingredient.get("ingredientId")),
                    quantity == null || quantity.isBlank() ? null : quantity);
        }
        for (Map<String, String> item : read("pantry-items.csv")) {
            jdbc.update(
                    "insert into pantry_item (account_id, ingredient_id) values (?, ?)",
                    Long.valueOf(item.get("accountId")),
                    Long.valueOf(item.get("ingredientId")));
        }
        // Explicit IDs bypass the identity sequences; move them past the loaded rows.
        for (String table : List.of("account", "recipe")) {
            jdbc.queryForObject(
                    "select setval(pg_get_serial_sequence('"
                            + table
                            + "', 'id'), "
                            + "(select max(id) from "
                            + table
                            + "))",
                    Long.class);
        }
        LOG.info("Loaded test data from {}", directory);
    }

    private List<Map<String, String>> read(String file) throws IOException {
        List<List<String>> rows =
                parseCsv(Files.readString(directory.resolve(file), StandardCharsets.UTF_8));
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

    /**
     * Directory of the test data: the configured file-system path if it exists, else data/test,
     * else ../data/test (relative to the working directory); fails with a message naming all tried
     * paths if none exists.
     */
    static Path resolveDirectory(String configured, Path workingDirectory) {
        List<Path> candidates =
                List.of(
                        workingDirectory.resolve(configured),
                        workingDirectory.resolve("data/test"),
                        workingDirectory.resolve("../data/test"));
        for (Path candidate : candidates) {
            if (Files.isDirectory(candidate)) {
                return candidate.normalize();
            }
        }
        throw new IllegalStateException(
                "Test data directory not found (working directory "
                        + workingDirectory
                        + "); tried: "
                        + candidates);
    }

    /** CSV per RFC 4180: quoted fields, doubled quotes, line breaks inside a field. */
    static List<List<String>> parseCsv(String text) {
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"' && i + 1 < text.length() && text.charAt(i + 1) == '"') {
                    field.append('"');
                    i++;
                } else if (c == '"') {
                    quoted = false;
                } else {
                    field.append(c);
                }
            } else if (c == '"') {
                quoted = true;
            } else if (c == ',') {
                row.add(field.toString());
                field.setLength(0);
            } else if (c == '\n' || c == '\r') {
                if (c == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
                    i++;
                }
                row.add(field.toString());
                field.setLength(0);
                if (!(row.size() == 1 && row.getFirst().isEmpty())) {
                    rows.add(row);
                }
                row = new ArrayList<>();
            } else {
                field.append(c);
            }
        }
        if (!field.isEmpty() || !row.isEmpty()) {
            row.add(field.toString());
            rows.add(row);
        }
        return rows;
    }
}
