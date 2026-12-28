package at.jausi.web;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

@ApiTest
@TestPropertySource(properties = "jausi.swagger.enabled=true")
class SwaggerApiTest {
    @LocalServerPort int port;

    @Test
    void enabledDocumentationRequiresARealSessionAndRetainsApiSecurity() {
        var anonymous = new ApiClient(port);
        assertThat(anonymous.get("/swagger").status()).isEqualTo(401);
        assertThat(anonymous.get("/swagger/openapi.yaml").status()).isEqualTo(401);

        var client = TestAccount.register(port).client();
        var page = client.get("/swagger");
        assertThat(page.status()).isEqualTo(200);
        assertThat(page.body()).contains("swagger-ui-bundle.js", "Jausi API");
        assertThat(page.headers().firstValue("content-security-policy"))
                .hasValueSatisfying(value -> assertThat(value).contains("script-src 'self'"));
        assertThat(page.headers().firstValue("cache-control")).contains("no-store");
        assertThat(client.get("/swagger/openapi.yaml").body()).startsWith("openapi: 3.1.0");
        assertThat(client.get("/swagger/swagger-ui-bundle.js").status()).isEqualTo(200);
        assertThat(client.get("/swagger/swagger-ui.css").status()).isEqualTo(200);
        assertThat(client.get("/swagger/init.js").status()).isEqualTo(200);
        assertThat(client.get("/webjars/swagger-ui/5.36.0/swagger-ui-bundle.js").status())
                .isEqualTo(403);
        assertThat(client.get("/api/pantry").status()).isEqualTo(200);
        assertThat(client.send("DELETE", "/api/account", null, false).status()).isEqualTo(403);
        assertThat(client.delete("/api/session").status()).isEqualTo(204);
        assertThat(client.get("/swagger").status()).isEqualTo(401);
    }
}
