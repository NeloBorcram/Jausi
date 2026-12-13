package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import at.jausi.support.TwoAccounts;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.web.server.LocalServerPort;

/** #174: PUT /api/account/avatar; the avatar belongs to the account of the session. */
@ApiTest
class AvatarTest {
    private static final String PATH = "/api/account/avatar";
    private static final String[] FIGURES = {
        "moehrchen", "apfi", "banani", "beeri", "brezi", "broc", "kaesi", "peri", "semmi"
    };

    @LocalServerPort int port;

    private static String avatarOf(ApiResponse response) {
        return response.json().path("avatar").isNull()
                ? null
                : response.json().path("avatar").asString("");
    }

    @Test
    void newAccountHasNoAvatarButTheFieldIsPresent() {
        TestAccount account = TestAccount.register(port);

        ApiResponse session = account.client().get("/api/session");

        assertThat(session.status()).as(session.toString()).isEqualTo(200);
        assertThat(session.json().has("avatar")).as(session.toString()).isTrue();
        assertThat(session.json().path("avatar").isNull()).as(session.toString()).isTrue();
    }

    @Test
    void everyFigureCanBeChosenAndIsReturnedBySessionCheck() {
        TestAccount account = TestAccount.register(port);

        for (String figure : FIGURES) {
            ApiResponse put = account.client().put(PATH, "{\"avatar\":\"" + figure + "\"}");

            assertThat(put.status()).as(put.toString()).isEqualTo(200);
            assertThat(put.json().path("email").asString("")).isEqualTo(account.email());
            assertThat(avatarOf(put)).isEqualTo(figure);
            assertThat(avatarOf(account.client().get("/api/session"))).isEqualTo(figure);
        }
    }

    @Test
    void nullGoesBackToTheInitial() {
        TestAccount account = TestAccount.register(port);
        account.client().put(PATH, "{\"avatar\":\"apfi\"}");

        ApiResponse put = account.client().put(PATH, "{\"avatar\":null}");

        assertThat(put.status()).as(put.toString()).isEqualTo(200);
        assertThat(avatarOf(put)).isNull();
        assertThat(avatarOf(account.client().get("/api/session"))).isNull();
    }

    @Test
    void avatarIsStoredOnTheServerAndSeenOnAnotherDevice() {
        TestAccount account = TestAccount.register(port);
        account.client().put(PATH, "{\"avatar\":\"broc\"}");

        ApiClient device = account.loginOnNewDevice(port);

        ApiResponse session = device.get("/api/session");
        assertThat(avatarOf(session)).as(session.toString()).isEqualTo("broc");
        ApiResponse login =
                new ApiClient(port)
                        .post(
                                "/api/session",
                                TestAccount.credentials(account.email(), account.password()));
        assertThat(avatarOf(login)).as(login.toString()).isEqualTo("broc");
    }

    @Test
    void anotherAccountCannotBeChangedThroughTheBody() {
        TwoAccounts accounts = TwoAccounts.register(port);
        accounts.owner().client().put(PATH, "{\"avatar\":\"peri\"}");

        ApiResponse put =
                accounts.other()
                        .client()
                        .put(
                                PATH,
                                "{\"avatar\":\"semmi\",\"email\":\""
                                        + accounts.owner().email()
                                        + "\",\"accountId\":1,\"id\":1}");

        // Extra fields never select an account: either rejected or ignored, never applied to the
        // owner.
        assertThat(put.status()).as(put.toString()).isIn(200, 400);
        assertThat(avatarOf(accounts.owner().client().get("/api/session"))).isEqualTo("peri");
        if (put.status() == 200) {
            assertThat(put.json().path("email").asString("")).isEqualTo(accounts.other().email());
            assertThat(avatarOf(accounts.other().client().get("/api/session"))).isEqualTo("semmi");
        }
    }

    @Test
    void choosingOnlyChangesTheOwnAccount() {
        TwoAccounts accounts = TwoAccounts.register(port);

        ApiResponse put = accounts.other().client().put(PATH, "{\"avatar\":\"kaesi\"}");

        assertThat(put.status()).as(put.toString()).isEqualTo(200);
        assertThat(avatarOf(accounts.owner().client().get("/api/session"))).isNull();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"avatar\":\"godzilla\"}",
                "{\"avatar\":\"Apfi\"}",
                "{\"avatar\":\"\"}",
                "{\"avatar\":\"initial\"}",
                "{\"avatar\":\"../apfi\"}",
                "{\"avatar\":3}",
                "{\"avatar\":[\"apfi\"]}",
                "{}",
                "\"apfi\"",
                "{\"avatar\":"
            })
    void invalidValuesAreRejectedWith400AndChangeNothing(String body) {
        TestAccount account = TestAccount.register(port);
        account.client().put(PATH, "{\"avatar\":\"beeri\"}");

        ApiResponse put = account.client().put(PATH, body);

        assertThat(put.status()).as(put.toString()).isEqualTo(400);
        assertThat(put.errorCode()).isEqualTo("VALIDATION");
        assertThat(avatarOf(account.client().get("/api/session"))).isEqualTo("beeri");
    }

    @Test
    void withoutSessionIsUnauthenticated() {
        ApiClient anonymous = new ApiClient(port);

        ApiResponse put = anonymous.put(PATH, "{\"avatar\":\"apfi\"}");

        assertThat(put.status()).as(put.toString()).isEqualTo(401);
        assertThat(put.errorCode()).isEqualTo("UNAUTHENTICATED");
    }

    @Test
    void withoutCsrfTokenIsForbiddenAndChangesNothing() {
        TestAccount account = TestAccount.register(port);

        ApiResponse put = account.client().send("PUT", PATH, "{\"avatar\":\"apfi\"}", false);

        assertThat(put.status()).as(put.toString()).isEqualTo(403);
        assertThat(avatarOf(account.client().get("/api/session"))).isNull();
    }
}
