package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** The avatar codes exist in three places; they must not drift apart. */
class AccountAvatarsTest {
    private static final Path SPEC = Path.of("../api/openapi.yaml");
    private static final Path MIGRATION =
            Path.of("src/main/resources/db/migration/V202612111400__account_avatar.sql");

    @Test
    void avatars_matchTheOpenApiEnum() throws IOException {
        String spec = Files.readString(SPEC, StandardCharsets.UTF_8);

        Matcher enumLine =
                Pattern.compile("(?m)^\\s*Avatar:\\s*\\R.*\\R\\s*enum: \\[(.*)]").matcher(spec);

        assertThat(enumLine.find()).as("schema Avatar with enum in openapi.yaml").isTrue();
        Set<String> codes =
                Arrays.stream(enumLine.group(1).split(","))
                        .map(String::strip)
                        .filter(code -> !code.equals("null"))
                        .collect(Collectors.toSet());
        assertThat(Account.AVATARS).isEqualTo(codes);
    }

    @Test
    void avatars_matchTheMigrationConstraint() throws IOException {
        String sql = Files.readString(MIGRATION, StandardCharsets.UTF_8);

        Matcher list = Pattern.compile("avatar in\\s*\\(([^)]*)\\)").matcher(sql);

        assertThat(list.find()).as("check constraint with avatar list").isTrue();
        Set<String> codes =
                Arrays.stream(list.group(1).split(","))
                        .map(code -> code.strip().replace("'", ""))
                        .collect(Collectors.toSet());
        assertThat(Account.AVATARS).isEqualTo(codes);
    }
}
