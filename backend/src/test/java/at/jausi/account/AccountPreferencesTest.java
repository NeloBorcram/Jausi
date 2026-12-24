package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

@ApiTest
@TestPropertySource(properties = "jausi.profile.enabled=true")
class AccountPreferencesTest {
    private static final String PATH = "/api/account/preferences";
    private static final String VEGAN =
            """
            {"diet":"VEGAN","preferredCookingMinutes":30,"preferredServings":2}
            """;
    private static final String EMPTY =
            """
            {"diet":null,"preferredCookingMinutes":null,"preferredServings":null}
            """;

    @LocalServerPort int port;
    @Autowired AccountRepository accounts;
    @Autowired AccountPreferencesRepository preferences;

    @Test
    void newAccountHasNoPreferencesAndNothingIsStored() {
        TestAccount account = TestAccount.register(port);
        ApiResponse result = account.client().get(PATH);
        assertEmpty(result);
        assertThat(preferences.findById(id(account))).isEmpty();
    }

    @Test
    void savePersistsAcrossDevicesAndClearRemovesTheRow() {
        TestAccount account = TestAccount.register(port);
        ApiResponse saved = account.client().put(PATH, VEGAN);
        assertThat(saved.status()).isEqualTo(200);
        assertThat(saved.headers().firstValue("cache-control")).hasValue("no-store");
        assertThat(saved.json().path("diet").asString()).isEqualTo("VEGAN");
        assertThat(saved.json().path("preferredCookingMinutes").intValue()).isEqualTo(30);
        assertThat(saved.json().path("preferredServings").intValue()).isEqualTo(2);
        ApiClient device = account.loginOnNewDevice(port);
        assertThat(device.get(PATH).json()).isEqualTo(saved.json());
        assertEmpty(device.put(PATH, EMPTY));
        assertEmpty(account.client().get(PATH));
        assertThat(preferences.findById(id(account))).isEmpty();
    }

    @Test
    void accountIdentityComesOnlyFromTheSession() {
        TestAccount owner = TestAccount.register(port);
        TestAccount other = TestAccount.register(port);
        assertThat(owner.client().put(PATH, VEGAN).status()).isEqualTo(200);
        assertEmpty(other.client().get(PATH));
        String spoof =
                """
                {"diet":"FLEXIBLE","preferredCookingMinutes":null,"preferredServings":null,"accountId":%d}
                """
                        .formatted(id(owner));
        assertThat(other.client().put(PATH, spoof).status()).isEqualTo(400);
        assertThat(owner.client().get(PATH).json().path("diet").asString()).isEqualTo("VEGAN");
        assertEmpty(other.client().get(PATH));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"diet\":\"VEGAN\",\"preferredCookingMinutes\":0,\"preferredServings\":2}",
                "{\"diet\":\"VEGAN\",\"preferredCookingMinutes\":241,\"preferredServings\":2}",
                "{\"diet\":\"VEGETARIAN\",\"preferredCookingMinutes\":1.5,\"preferredServings\":2}",
                "{\"diet\":\"VEGAN\",\"preferredCookingMinutes\":30,\"preferredServings\":13}",
                "{\"diet\":\"unknown\",\"preferredCookingMinutes\":30,\"preferredServings\":2}",
                "{\"diet\":null,\"preferredCookingMinutes\":null}",
                "{\"diet\":null,\"preferredCookingMinutes\":null,\"preferredServings\":null,\"allergy\":\"test\"}",
                "{\"diet\":null,\"preferredCookingMinutes\":null,\"preferredServings\":\"2\"}"
            })
    void invalidInputCannotChangeExistingPreferences(String body) {
        TestAccount account = TestAccount.register(port);
        ApiResponse saved = account.client().put(PATH, VEGAN);
        ApiResponse rejected = account.client().put(PATH, body);
        assertThat(rejected.status()).isEqualTo(400);
        assertThat(rejected.errorCode()).isEqualTo("VALIDATION");
        assertThat(account.client().get(PATH).json()).isEqualTo(saved.json());
    }

    @Test
    void authorizationAndCsrfAreRequired() {
        ApiClient anonymous = new ApiClient(port);
        assertThat(anonymous.get(PATH).status()).isEqualTo(401);
        assertThat(anonymous.put(PATH, VEGAN).status()).isEqualTo(401);
        TestAccount account = TestAccount.register(port);
        assertThat(account.client().send("PUT", PATH, VEGAN, false).status()).isEqualTo(403);
        assertEmpty(account.client().get(PATH));
    }

    @Test
    void accountDeletionAlsoDeletesPreferences() {
        TestAccount account = TestAccount.register(port);
        long id = id(account);
        assertThat(account.client().put(PATH, VEGAN).status()).isEqualTo(200);
        assertThat(
                        account.client()
                                .delete("/api/account", Map.of("password", account.password()))
                                .status())
                .isEqualTo(204);
        assertThat(preferences.findById(id)).isEmpty();
    }

    private long id(TestAccount account) {
        return accounts.findByEmail(account.email()).orElseThrow().getId();
    }

    private static void assertEmpty(ApiResponse result) {
        assertThat(result.status()).isEqualTo(200);
        assertThat(result.headers().firstValue("cache-control")).hasValue("no-store");
        assertThat(result.json().path("enabled").asBoolean()).isTrue();
        for (String field : new String[] {"diet", "preferredCookingMinutes", "preferredServings"}) {
            assertThat(result.json().path(field).isNull()).isTrue();
        }
    }
}
