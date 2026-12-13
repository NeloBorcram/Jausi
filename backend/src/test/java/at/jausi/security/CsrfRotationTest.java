package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

/** The CSRF token is renewed on login (CsrfAuthenticationStrategy in SessionLogin). */
@ApiTest
class CsrfRotationTest {
    @LocalServerPort int port;

    @Test
    void loginReplacesTheCsrfTokenAndTheOldTokenIsRejected() throws Exception {
        TestAccount account = TestAccount.register(port);
        ApiClient device = new ApiClient(port);
        String before = device.csrfToken();
        assertThat(before).isNotBlank();

        ApiResponse login =
                device.post("/api/session", credentials(account.email(), account.password()));
        assertThat(login.status()).as(login.toString()).isEqualTo(200);

        String after = device.csrfToken();
        assertThat(after).isNotBlank().isNotEqualTo(before);

        // Old token in the header, current cookies: must be refused as a CSRF failure.
        assertThat(delete(device.cookies(), before)).isEqualTo(403);
        // New token: the state-changing request (logout) works.
        assertThat(delete(device.cookies(), after)).isEqualTo(204);
    }

    private int delete(Map<String, String> cookies, String token)
            throws IOException, InterruptedException {
        HttpRequest request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/session"))
                        .header("Accept", "application/json")
                        .header(ApiClient.CSRF_HEADER, token)
                        .header(
                                "Cookie",
                                cookies.entrySet().stream()
                                        .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                                        .collect(Collectors.joining("; ")))
                        .DELETE()
                        .build();
        return HttpClient.newHttpClient()
                .send(request, HttpResponse.BodyHandlers.ofString())
                .statusCode();
    }
}
