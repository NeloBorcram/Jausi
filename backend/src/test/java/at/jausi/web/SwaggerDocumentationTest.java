package at.jausi.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

class SwaggerDocumentationTest {
    private static final String STAGING = "https://auth-staging.jausi.at/realms/jausi";
    private static final String PRODUCTION = "https://auth.jausi.at/realms/jausi";
    private final CurrentAccount account = mock(CurrentAccount.class);
    private final CurrentRoles roles = mock(CurrentRoles.class);

    @Test
    void productionAndUnknownEnvironmentAreOffByDefault() {
        for (String issuer : new String[] {PRODUCTION, "", STAGING + ".invalid"}) {
            var docs = new SwaggerDocumentation(account, roles, "auto", true, issuer);
            assertThat(docs.index().getStatusCode().value()).isEqualTo(404);
            assertThat(docs.asset("openapi.yaml").getStatusCode().value()).isEqualTo(404);
        }
        verifyNoInteractions(account, roles);
    }

    @Test
    void explicitDisableAlsoWinsOnStaging() {
        var docs = new SwaggerDocumentation(account, roles, "false", true, STAGING);
        assertThat(docs.index().getStatusCode().value()).isEqualTo(404);
        assertThat(docs.asset("swagger-ui-bundle.js").getStatusCode().value()).isEqualTo(404);
        verifyNoInteractions(account, roles);
    }

    @Test
    void stagingRequiresAnEffectivePrivilegedRoleForEveryResource() throws Exception {
        var docs = new SwaggerDocumentation(account, roles, "auto", true, STAGING);
        var page = docs.index();
        assertThat(page.getStatusCode().value()).isEqualTo(200);
        assertThat(page.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(page.getBody().getContentAsString(StandardCharsets.UTF_8))
                .contains("/swagger/openapi", "Jausi API");
        verify(roles).requireAny(AppRole.OWNER, AppRole.ADMIN, AppRole.DEV);
        doThrow(
                        new ApiException(
                                org.springframework.http.HttpStatus.FORBIDDEN,
                                "FORBIDDEN",
                                null,
                                java.util.List.of()))
                .when(roles)
                .requireAny(AppRole.OWNER, AppRole.ADMIN, AppRole.DEV);
        assertThatThrownBy(() -> docs.asset("openapi.yaml")).isInstanceOf(ApiException.class);
    }

    @Test
    void localOptInRequiresAnAccountAndServesTheBundledContractAndAssets() throws Exception {
        var docs = new SwaggerDocumentation(account, roles, "true", false, "");
        doThrow(new AuthenticationCredentialsNotFoundException("No session")).when(account).get();
        assertThatThrownBy(docs::index)
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
        org.mockito.Mockito.reset(account);
        var spec = docs.asset("openapi.yaml");
        assertThat(spec.getStatusCode().value()).isEqualTo(200);
        assertThat(spec.getBody().getContentAsString(StandardCharsets.UTF_8))
                .startsWith("openapi: 3.1.0")
                .contains("/v1/external/mcp:");
        assertThat(docs.asset("swagger-ui-bundle.js").getBody().exists()).isTrue();
        assertThat(docs.asset("swagger-ui.css").getBody().exists()).isTrue();
        assertThat(docs.asset("init.js").getBody().exists()).isTrue();
        assertThat(docs.asset("index.html").getStatusCode().value()).isEqualTo(404);
        verifyNoInteractions(roles);
    }
}
