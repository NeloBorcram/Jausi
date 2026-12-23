package at.jausi.security;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.stream.Collectors;

/** Normal deployments must not expose the opt-in logout delivery endpoint. */
@ApiTest
class BackChannelLogoutDisabledTest {
    @LocalServerPort int port;

    private HttpRequest.Builder request() {
        return HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/api/auth/backchannel-logout"))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString("logout_token=test-invalid-token"));
    }

    @Test
    void defaultConfigurationRejectsAnonymousDelivery() throws Exception {
        var response =
                HttpClient.newHttpClient()
                        .send(request().build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isIn(401, 403, 404);
    }

    @Test
    void normalSessionAndCsrfTokenCannotActivateAnOptInEndpoint() throws Exception {
        var browser = TestAccount.register(port).client();
        var csrf = browser.csrfToken();
        var cookies =
                browser.cookies().entrySet().stream()
                        .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                        .collect(Collectors.joining("; "));
        var response =
                HttpClient.newHttpClient()
                        .send(
                                request()
                                        .header("Cookie", cookies)
                                        .header("X-XSRF-TOKEN", csrf)
                                        .build(),
                                HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isIn(401, 403, 404);
        assertThat(browser.get("/api/session").status()).isEqualTo(200);
    }
}
