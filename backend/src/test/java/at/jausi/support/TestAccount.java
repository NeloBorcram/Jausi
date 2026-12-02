package at.jausi.support;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** An account registered through the API, with a client that is logged in as this account. */
public record TestAccount(String email, String password, ApiClient client) {
    public static final String DEFAULT_PASSWORD = "correct-horse-1";

    /** Unique, already normalized e-mail address on a reserved domain (no real personal data). */
    public static String uniqueEmail() {
        return "user-" + UUID.randomUUID() + "@test.invalid";
    }

    /** Registers a new account via POST /api/account; the returned client holds its session. */
    public static TestAccount register(int port) {
        ApiClient client = new ApiClient(port);
        String email = uniqueEmail();
        ApiResponse response = client.post("/api/account", credentials(email, DEFAULT_PASSWORD));
        assertThat(response.status()).as("registration of %s: %s", email, response).isEqualTo(201);
        return new TestAccount(email, DEFAULT_PASSWORD, client);
    }

    public static Map<String, String> credentials(String email, String password) {
        return Map.of("email", email, "password", password);
    }

    /** A further, independent login of this account (e.g. a second device). */
    public ApiClient loginOnNewDevice(int port) {
        ApiClient device = new ApiClient(port);
        ApiResponse response = device.post("/api/session", credentials(email, password));
        assertThat(response.status()).as("login of %s: %s", email, response).isEqualTo(200);
        return device;
    }
}
