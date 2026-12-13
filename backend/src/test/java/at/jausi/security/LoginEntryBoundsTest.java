package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;

/** Size and number of the entries kept by the login lock (ADR-0007). */
@ApiTest
class LoginEntryBoundsTest {
    /** Longest textual form of an IP address (IPv6 with an embedded IPv4 address). */
    private static final int MAX_ADDRESS_LENGTH = 45;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @LocalServerPort int port;
    @Autowired LoginAttempts attempts;

    @BeforeEach
    void forgetEarlierAttempts() {
        attempts.reset();
    }

    /** One login request with the given X-Forwarded-For header. */
    private ApiResponse loginFrom(String forwardedFor, String email, String password)
            throws Exception {
        String token = new ApiClient(port).csrfToken();
        HttpResponse<String> response =
                HttpClient.newHttpClient()
                        .send(
                                HttpRequest.newBuilder(
                                                URI.create(
                                                        "http://localhost:"
                                                                + port
                                                                + "/api/session"))
                                        .header("Accept", "application/json")
                                        .header("Content-Type", "application/json")
                                        .header("Cookie", ApiClient.CSRF_COOKIE + "=" + token)
                                        .header(ApiClient.CSRF_HEADER, token)
                                        .header("X-Forwarded-For", forwardedFor)
                                        .POST(
                                                HttpRequest.BodyPublishers.ofString(
                                                        JSON.writeValueAsString(
                                                                credentials(email, password))))
                                        .build(),
                                HttpResponse.BodyHandlers.ofString());
        return new ApiResponse(response.statusCode(), response.headers(), response.body());
    }

    /** Keys of every map held by the login lock. */
    private List<String> storedKeys() {
        List<String> keys = new ArrayList<>();
        for (var field : LoginAttempts.class.getDeclaredFields()) {
            if (Map.class.isAssignableFrom(field.getType())) {
                Map<?, ?> map = (Map<?, ?>) ReflectionTestUtils.getField(attempts, field.getName());
                map.keySet().forEach(key -> keys.add(String.valueOf(key)));
            }
        }
        return keys;
    }

    @Test
    void storedClientAddressIsNoLongerThanAnIpAddress() throws Exception {
        String email = TestAccount.uniqueEmail();
        for (String forwardedFor :
                new String[] {
                    "a".repeat(4_000),
                    "1".repeat(4_000) + ", 203.0.113.1",
                    "2001:db8::1%" + "z".repeat(4_000)
                }) {
            ApiResponse response = loginFrom(forwardedFor, email, "wrong-password");
            assertThat(response.status()).as(response.toString()).isEqualTo(401);
        }

        // e-mail, one separator and the client address
        assertThat(storedKeys())
                .isNotEmpty()
                .allSatisfy(key ->
                        assertThat(key.length())
                                .isLessThanOrEqualTo(email.length() + 1 + MAX_ADDRESS_LENGTH));
    }

    @Test
    void fiveFailuresWithAnOverlongForwardingHeaderStillBlock() throws Exception {
        String email = TestAccount.uniqueEmail();
        String forwardedFor = "a".repeat(4_000);
        for (int i = 1; i <= 5; i++) {
            assertThat(loginFrom(forwardedFor, email, "wrong-password").status())
                    .as("failure " + i)
                    .isEqualTo(401);
        }

        assertThat(loginFrom(forwardedFor, email, "wrong-password").status()).isEqualTo(429);
    }

    @Test
    void fullLengthIpv6AddressesAreCountedSeparately() throws Exception {
        String email = TestAccount.uniqueEmail();
        String first = "2001:db8:ffff:ffff:ffff:ffff:ffff:fff1";
        String second = "2001:db8:ffff:ffff:ffff:ffff:ffff:fff2";
        for (int i = 1; i <= 5; i++) {
            assertThat(loginFrom(first, email, "wrong-password").status())
                    .as("failure " + i)
                    .isEqualTo(401);
        }

        assertThat(loginFrom(first, email, "wrong-password").status()).isEqualTo(429);
        assertThat(loginFrom(second, email, "wrong-password").status()).isEqualTo(401);
    }

    @Test
    void passwordOver72BytesCreatesNoEntry() {
        assertRejectedWithoutEntry("p".repeat(73));
        assertRejectedWithoutEntry("ä".repeat(37)); // 37 characters, 74 bytes in UTF-8
    }

    @Test
    void missingPasswordCreatesNoEntry() {
        assertRejectedWithoutEntry(null);
    }

    private void assertRejectedWithoutEntry(String password) {
        Map<String, String> body = new HashMap<>();
        body.put("email", TestAccount.uniqueEmail());
        body.put("password", password);

        ApiResponse response = new ApiClient(port).post("/api/session", body);

        assertThat(response.status()).as(response.toString()).isEqualTo(401);
        assertThat(response.errorCode()).isEqualTo("LOGIN_FAILED");
        assertThat(attempts.size()).as("login lock entries").isZero();
    }
}
