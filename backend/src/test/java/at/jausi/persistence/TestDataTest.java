package at.jausi.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** Test data from data/test is loaded in profile dev. */
@SpringBootTest
@ActiveProfiles("dev")
@Import(TestcontainersConfiguration.class)
class TestDataTest {
    @Autowired JdbcTemplate jdbc;

    @Test
    void testDataIsLoadedForTestAccount() {
        assertThat(count("select count(*) from account where id = 1")).isOne();
        assertThat(count("select count(*) from recipe where account_id = 1")).isEqualTo(24);
        assertThat(count("select count(*) from recipe_ingredient")).isEqualTo(188);
        assertThat(count("select count(*) from pantry_item where account_id = 1")).isEqualTo(30);
        assertThat(
                        jdbc.queryForObject(
                                "select normalized_name from recipe where name = 'Kaiserschmarrn'",
                                String.class))
                .isEqualTo("kaiserschmarrn");
    }

    @Test
    void newAccountsAndRecipesGetFreeIds() {
        Long account =
                jdbc.queryForObject(
                        "insert into account (email, password_hash) values ('new@test.invalid', 'hash') returning id",
                        Long.class);
        Long recipe =
                jdbc.queryForObject(
                        "insert into recipe (account_id, name, normalized_name, instructions) "
                                + "values (?, 'New', 'new', 'Cook') returning id",
                        Long.class,
                        account);
        assertThat(account).isGreaterThan(1L);
        assertThat(recipe).isGreaterThan(24L);
    }

    private long count(String sql) {
        return jdbc.queryForObject(sql, Long.class);
    }
}
