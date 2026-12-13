package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/**
 * POST /api/account: per field, REQUIRED has priority over length and format reasons,
 * deterministically.
 */
@ApiTest
class RegistrationValidationPriorityTest {
    private static final int REPEATS = 20;

    @LocalServerPort int port;

    private void assertSingleFieldReason(ApiResponse response, String field, String reason) {
        assertThat(response.status()).as(response.toString()).isEqualTo(400);
        assertThat(response.errorCode()).isEqualTo("VALIDATION");
        int count = 0;
        for (JsonNode entry : response.json().path("error").path("fields")) {
            if (field.equals(entry.path("field").asString(""))) {
                count++;
                assertThat(entry.path("reason").asString(""))
                        .as(response.toString())
                        .isEqualTo(reason);
            }
        }
        assertThat(count).as("errors for %s: %s", field, response).isEqualTo(1);
    }

    @Test
    void emptyPasswordIsAlwaysRequiredNeverTooShort() {
        for (int i = 0; i < REPEATS; i++) {
            ApiResponse response =
                    new ApiClient(port)
                            .post("/api/account", credentials(TestAccount.uniqueEmail(), ""));
            assertSingleFieldReason(response, "password", "REQUIRED");
        }
    }

    @Test
    void emptyEmailIsAlwaysRequiredNeverInvalidEmail() {
        for (int i = 0; i < REPEATS; i++) {
            ApiResponse response =
                    new ApiClient(port).post("/api/account", credentials("", "secret123"));
            assertSingleFieldReason(response, "email", "REQUIRED");
        }
    }

    @Test
    void threeCharacterPasswordIsOnlyTooShort() {
        for (int i = 0; i < REPEATS; i++) {
            ApiResponse response =
                    new ApiClient(port)
                            .post("/api/account", credentials(TestAccount.uniqueEmail(), "abc"));
            assertSingleFieldReason(response, "password", "TOO_SHORT");
        }
    }
}
