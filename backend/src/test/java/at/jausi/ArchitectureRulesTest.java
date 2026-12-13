package at.jausi;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * Guards the module rule of docs/architecture.md by scanning the main sources as plain text: every
 * module writes only its own tables, the ingredient catalog is read-only for everyone, and the
 * account of a request comes only from CurrentAccount.
 *
 * <p>What a source scan cannot prove: that a module never writes foreign tables through generic SQL
 * strings (only the use of JdbcTemplate and EntityManager is restricted), and the deletion cascade
 * of an account (a database constraint, covered by AccountDeletionTest). The dev-only loader in
 * at.jausi.devdata writes across modules on purpose and is exempt.
 */
class ArchitectureRulesTest {
    private static final Path MAIN = Path.of("src/main/java/at/jausi");
    private static final String DEV_ONLY_MODULE = "devdata";
    private static final Pattern REPOSITORY_DECLARATION =
            Pattern.compile("(?:interface|class)\\s+(\\w+Repository)\\b");
    private static final Pattern ENTITY_DECLARATION =
            Pattern.compile("@Entity\\b[\\s\\S]*?\\bclass\\s+(\\w+)");

    private record Source(String module, String file, String text) {}

    @Test
    void repositoryOfAnotherModuleIsNeverUsed() {
        List<Source> sources = sources();
        List<String> violations = new ArrayList<>();
        for (Source owner : sources) {
            Matcher declaration = REPOSITORY_DECLARATION.matcher(owner.text());
            while (declaration.find()) {
                Pattern use = Pattern.compile("\\b" + declaration.group(1) + "\\b");
                for (Source other : sources) {
                    if (!other.module().equals(owner.module())
                            && !other.module().equals(DEV_ONLY_MODULE)
                            && use.matcher(other.text()).find()) {
                        violations.add(
                                other.module()
                                        + "/"
                                        + other.file()
                                        + " uses "
                                        + declaration.group(1)
                                        + " of module "
                                        + owner.module());
                    }
                }
            }
        }
        assertThat(violations).isEmpty();
    }

    @Test
    void ingredientRepositoryIsReachedOnlyThroughTheCatalog() {
        List<String> users =
                sources().stream()
                        .filter(source ->
                                Pattern.compile("\\bIngredientRepository\\b")
                                        .matcher(source.text())
                                        .find())
                        .map(source -> source.module() + "/" + source.file())
                        .toList();
        assertThat(users)
                .containsExactlyInAnyOrder(
                        "catalog/IngredientCatalog.java", "catalog/IngredientRepository.java");
    }

    @Test
    void catalogRepositoryOffersNoWriteAccess() {
        String text = read(MAIN.resolve("catalog/IngredientRepository.java"));
        assertThat(text).doesNotContain("CrudRepository", "JpaRepository", "@Modifying");
        assertThat(
                        Pattern.compile(
                                        "\\b(save|saveAll|saveAndFlush|delete\\w*|insert\\w*|update\\w*)\\s*\\(")
                                .matcher(text)
                                .find())
                .isFalse();
    }

    @Test
    void catalogEntitiesAreNeverCreatedOutsideTheCatalog() {
        List<Source> sources = sources();
        List<String> violations = new ArrayList<>();
        for (Source owner : sources) {
            Matcher entity = ENTITY_DECLARATION.matcher(owner.text());
            while (entity.find()) {
                Pattern creation = Pattern.compile("\\bnew\\s+" + entity.group(1) + "\\s*\\(");
                for (Source other : sources) {
                    if (!other.module().equals(owner.module())
                            && !other.module().equals(DEV_ONLY_MODULE)
                            && creation.matcher(other.text()).find()) {
                        violations.add(
                                other.module()
                                        + "/"
                                        + other.file()
                                        + " creates "
                                        + entity.group(1)
                                        + " of module "
                                        + owner.module());
                    }
                }
            }
        }
        assertThat(violations).isEmpty();
    }

    @Test
    void rawSqlAccessExistsOnlyInTheDevOnlyLoader() {
        List<String> users =
                sources().stream()
                        .filter(source -> !source.module().equals(DEV_ONLY_MODULE))
                        .filter(source ->
                                Pattern.compile(
                                                "\\b(JdbcTemplate|EntityManager|NamedParameterJdbcTemplate)\\b")
                                        .matcher(source.text())
                                        .find())
                        .map(source -> source.module() + "/" + source.file())
                        .toList();
        assertThat(users).isEmpty();
    }

    @Test
    void controllersNeverTakeAnAccountFromTheRequest() {
        Pattern requestInput =
                Pattern.compile(
                        "@(RequestParam|PathVariable|RequestHeader|CookieValue)\\b(\\([^)]*\\))?\\s+[\\w<>?,. ]+?\\s+(\\w+)\\s*[,)]");
        List<String> violations = new ArrayList<>();
        for (Source source : sources()) {
            if (!source.file().endsWith("Controller.java")) {
                continue;
            }
            if (Pattern.compile("(?i)account_?id").matcher(source.text()).find()) {
                violations.add(source.file() + " mentions an account id");
            }
            Matcher parameter = requestInput.matcher(source.text());
            while (parameter.find()) {
                String declared = parameter.group(3);
                if (declared.toLowerCase().contains("account")) {
                    violations.add(
                            source.file() + " reads the account from the request: " + declared);
                }
            }
        }
        assertThat(violations).isEmpty();
    }

    @Test
    void accountOfAnAccountScopedControllerComesFromCurrentAccount() {
        for (String controller :
                List.of("pantry/PantryController.java", "recipes/RecipeController.java")) {
            String text = read(MAIN.resolve(controller));
            assertThat(text).as(controller).contains("CurrentAccount");
            assertThat(text).as(controller).contains("currentAccount.id()");
        }
    }

    @Test
    void sessionPrincipalIsReadOnlyByTheAccountAndSecurityModules() {
        List<String> users =
                sources().stream()
                        .filter(source -> !List.of("account", "security").contains(source.module()))
                        .filter(source ->
                                Pattern.compile(
                                                "\\b(SecurityContextHolder|AccountPrincipal|AuthenticationPrincipal|HttpSession)\\b")
                                        .matcher(source.text())
                                        .find())
                        .map(source -> source.module() + "/" + source.file())
                        .toList();
        assertThat(users).isEmpty();
    }

    @Test
    void scanFindsTheModules() {
        assertThat(sources().stream().map(Source::module).distinct().toList())
                .contains("account", "catalog", "pantry", "recipes");
    }

    private static List<Source> sources() {
        try (Stream<Path> files = Files.walk(MAIN)) {
            return files.filter(path -> path.toString().endsWith(".java"))
                    .map(path -> {
                        Path relative = MAIN.relativize(path);
                        String module =
                                relative.getNameCount() > 1 ? relative.getName(0).toString() : "";
                        return new Source(
                                module,
                                relative.toString().replace('\\', '/').replaceFirst("^[^/]*/", ""),
                                read(path));
                    })
                    .toList();
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    private static String read(Path path) {
        try {
            return Files.readString(path, StandardCharsets.UTF_8);
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }
}
