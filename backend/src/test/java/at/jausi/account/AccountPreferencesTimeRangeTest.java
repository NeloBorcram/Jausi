package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

/** The time range is optional, account-bound and backward compatible with earlier clients. */
@ApiTest
@TestPropertySource(properties = "jausi.profile.enabled=true")
class AccountPreferencesTimeRangeTest {
    private static final String PATH = "/api/account/preferences";

    @LocalServerPort int port;

    @Test
    void rangePersistsThroughOlderUnrelatedEditsAndCanBeCleared() {
        var account = TestAccount.register(port);
        var other = TestAccount.register(port);
        var saved =
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":"VEGAN","preferredCookingMinutes":45,"preferredServings":2,
                                "preferredCookingMinutesMin":15,"preferredCookingMinutesMax":45}
                                """);
        assertRange(saved, 15, 45);
        assertRange(account.loginOnNewDevice(port).get(PATH), 15, 45);
        assertThat(other.client().get(PATH).json().path("preferredCookingMinutesMin").isNull())
                .isTrue();
        var legacy =
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":"VEGETARIAN","preferredCookingMinutes":45,"preferredServings":4}
                                """);
        assertRange(legacy, 15, 45);
        var cleared =
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":null,"preferredCookingMinutes":null,"preferredServings":null,
                                "preferredCookingMinutesMin":null,"preferredCookingMinutesMax":null}
                                """);
        assertThat(cleared.status()).isEqualTo(200);
        assertThat(cleared.json().path("preferredCookingMinutesMin").isNull()).isTrue();
        assertThat(cleared.json().path("preferredCookingMinutesMax").isNull()).isTrue();
    }

    @Test
    void rejectsReversedOutOfRangeAndIncompleteRangeWithoutChangingSavedData() {
        var account = TestAccount.register(port);
        var saved =
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":null,"preferredCookingMinutes":30,"preferredServings":null,
                                "preferredCookingMinutesMin":15,"preferredCookingMinutesMax":30}
                                """);
        assertRange(saved, 15, 30);
        for (String invalid :
                new String[] {
                    "\"preferredCookingMinutesMin\":40,\"preferredCookingMinutesMax\":30",
                    "\"preferredCookingMinutesMin\":0,\"preferredCookingMinutesMax\":30",
                    "\"preferredCookingMinutesMin\":15,\"preferredCookingMinutesMax\":241",
                    "\"preferredCookingMinutesMin\":15",
                    "\"preferredCookingMinutesMin\":null,\"preferredCookingMinutesMax\":30",
                    "\"preferredCookingMinutesMin\":15,\"preferredCookingMinutesMax\":45"
                }) {
            var rejected =
                    account.client()
                            .put(
                                    PATH,
                                    "{\"diet\":null,\"preferredCookingMinutes\":30,\"preferredServings\":null,"
                                            + invalid
                                            + "}");
            assertThat(rejected.status()).isEqualTo(400);
            assertThat(account.client().get(PATH).json()).isEqualTo(saved.json());
        }
    }

    @Test
    void legacyExactRemainsExactAndExplicitLegacyTimeEditReplacesRange() {
        var account = TestAccount.register(port);
        assertRange(
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":null,"preferredCookingMinutes":30,"preferredServings":null}
                                """),
                30,
                30);
        assertRange(
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":null,"preferredCookingMinutes":45,"preferredServings":null,
                                "preferredCookingMinutesMin":15,"preferredCookingMinutesMax":45}
                                """),
                15,
                45);
        assertRange(
                account.client()
                        .put(
                                PATH,
                                """
                                {"diet":null,"preferredCookingMinutes":25,"preferredServings":null}
                                """),
                25,
                25);
    }

    private static void assertRange(ApiResponse response, int min, int max) {
        assertThat(response.status()).isEqualTo(200);
        assertThat(response.json().path("preferredCookingMinutesMin").intValue()).isEqualTo(min);
        assertThat(response.json().path("preferredCookingMinutesMax").intValue()).isEqualTo(max);
        assertThat(response.json().path("preferredCookingMinutes").intValue()).isEqualTo(max);
    }
}
