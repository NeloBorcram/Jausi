package at.jausi.devdata;

import static at.jausi.support.TestAccount.credentials;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** The demo account of the Docker start: complete, repeatable and locked out of production. */
@ApiTest
@ActiveProfiles("demo")
class DemoDataLoaderTest {
    @LocalServerPort int port;
    @Autowired DemoDataLoader loader;
    @Autowired JdbcTemplate jdbc;

    @Test
    void demoAccountHasRecipesAndPantryAndCanSignIn() {
        ApiClient client = new ApiClient(port);
        ApiResponse login =
                client.post(
                        "/api/session",
                        credentials(DemoDataLoader.DEMO_EMAIL, DemoDataLoader.DEMO_PASSWORD));
        assertThat(login.status()).as(login.toString()).isEqualTo(200);
        assertThat(demoCount("recipe")).isEqualTo(7);
        assertThat(demoCount("pantry_item")).isEqualTo(14);
    }

    @Test
    void secondRunCreatesNoDuplicates() throws Exception {
        ApplicationArguments none = new DefaultApplicationArguments();
        loader.run(none);
        loader.run(none);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from account where email = ?",
                                Integer.class,
                                DemoDataLoader.DEMO_EMAIL))
                .isEqualTo(1);
        assertThat(demoCount("recipe")).isEqualTo(7);
    }

    @Test
    void demoTogetherWithAzureFailsTheStart() {
        new ApplicationContextRunner()
                .withUserConfiguration(DemoNotInProduction.class)
                .withInitializer(c -> c.getEnvironment().setActiveProfiles("demo", "azure"))
                .run(context ->
                        assertThat(context)
                                .hasFailed()
                                .getFailure()
                                .hasRootCauseInstanceOf(IllegalStateException.class));
        new ApplicationContextRunner()
                .withUserConfiguration(DemoDataLoader.class)
                .withInitializer(c -> c.getEnvironment().setActiveProfiles("demo", "azure"))
                .run(context -> assertThat(context).doesNotHaveBean(DemoDataLoader.class));
    }

    @Test
    void developmentDataCannotStartWithIdentityOrSecureDeployment() {
        for (String profile : new String[] {"dev", "demo"}) {
            new ApplicationContextRunner()
                    .withUserConfiguration(DemoNotInProduction.class)
                    .withInitializer(c -> c.getEnvironment().setActiveProfiles(profile, "identity"))
                    .run(context -> assertThat(context).hasFailed());
            new ApplicationContextRunner()
                    .withUserConfiguration(DemoNotInProduction.class)
                    .withInitializer(c -> c.getEnvironment().setActiveProfiles(profile))
                    .withPropertyValues("server.servlet.session.cookie.secure=true")
                    .run(context -> assertThat(context).hasFailed());
        }
    }

    private int demoCount(String table) {
        return jdbc.queryForObject(
                "select count(*) from "
                        + table
                        + " where account_id = (select id from account where email = ?)",
                Integer.class,
                DemoDataLoader.DEMO_EMAIL);
    }
}
