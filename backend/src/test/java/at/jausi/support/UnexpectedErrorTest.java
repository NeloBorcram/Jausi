package at.jausi.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import at.jausi.catalog.IngredientCatalog;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Unexpected server errors use the contract format of api/openapi.yaml 0.4.0: status 500, JSON
 * {"error":{"code":"INTERNAL"}}, no message, no details, no stack trace, whatever the Accept header
 * says.
 */
@ApiTest
class UnexpectedErrorTest {
    private static final String SECRET = "secret-internal-detail-4711";

    @LocalServerPort int port;
    @MockitoSpyBean IngredientCatalog catalog;

    private HttpResponse<String> getIngredients(ApiClient client, String accept)
            throws IOException, InterruptedException {
        HttpRequest request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/ingredients"))
                        .header("Accept", accept)
                        .header(
                                "Cookie",
                                client.cookies().entrySet().stream()
                                        .map(cookie -> cookie.getKey() + "=" + cookie.getValue())
                                        .collect(Collectors.joining("; ")))
                        .GET()
                        .build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
    }

    private void assertInternalError(HttpResponse<String> response) {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(500);
        assertThat(response.headers().firstValue("Content-Type").orElse(""))
                .contains("application/json");
        JsonNode json = JsonMapper.builder().build().readTree(response.body());
        assertThat(json.path("error").path("code").asString()).isEqualTo("INTERNAL");
        assertThat(json.path("error").has("fields")).as(response.body()).isFalse();
        assertThat(response.body())
                .doesNotContain(SECRET)
                .doesNotContain("RuntimeException")
                .doesNotContain("at.jausi")
                .doesNotContain("stackTrace")
                .doesNotContain("trace");
    }

    @Test
    void unexpectedExceptionAnswers500InTheContractFormat() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        doThrow(new RuntimeException(SECRET)).when(catalog).suggestWithHints(any());

        assertInternalError(getIngredients(client, "application/json"));
    }

    @Test
    void unexpectedExceptionAnswersJsonEvenWhenTheClientAcceptsHtmlFirst() throws Exception {
        ApiClient client = TestAccount.register(port).client();
        doThrow(new RuntimeException(SECRET)).when(catalog).suggestWithHints(any());

        assertInternalError(getIngredients(client, "text/html, application/json"));
    }
}
