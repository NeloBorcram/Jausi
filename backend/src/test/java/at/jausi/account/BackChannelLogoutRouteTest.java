package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import at.jausi.account.BackChannelRevocationStore.Outcome;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

/** The internal delivery accepts exactly one signed form token, never a public browser route. */
class BackChannelLogoutRouteTest {
    private static final String ISSUER = "https://identity.example.invalid/realms/jausi";
    private static final String CLIENT = "jausi";
    private static final String TOKEN = "test-logout-token";
    private static final Instant EXP = Instant.now().plusSeconds(120);

    private final BackChannelLogoutTokenVerifier verifier =
            mock(BackChannelLogoutTokenVerifier.class);
    private final BackChannelRevocationStore store = mock(BackChannelRevocationStore.class);
    private final BackChannelLogoutController controller =
            new BackChannelLogoutController(verifier, store, ISSUER, CLIENT);

    @BeforeEach
    void validToken() {
        when(verifier.verify(TOKEN))
                .thenReturn(
                        Jwt.withTokenValue(TOKEN)
                                .header("alg", "RS256")
                                .issuer(ISSUER)
                                .audience(List.of(CLIENT))
                                .claim("sid", "test-session")
                                .subject("test-user")
                                .claim("jti", "test-delivery")
                                .issuedAt(EXP.minusSeconds(120))
                                .expiresAt(EXP)
                                .build());
        when(store.record(ISSUER, CLIENT, "test-session", "test-user", "test-delivery", EXP))
                .thenReturn(Outcome.RECORDED);
    }

    private MockHttpServletRequest internalRequest() {
        var request = new MockHttpServletRequest();
        request.addHeader("Host", "staging-app:8080");
        return request;
    }

    private MultiValueMap<String, String> tokenForm() {
        var data = new LinkedMultiValueMap<String, String>();
        data.add("logout_token", TOKEN);
        return data;
    }

    @Test
    void directStagingHostWithSingleTokenCanDeliver() {
        var response = controller.receive(tokenForm(), internalRequest());
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
    }

    @Test
    void publicHostIsNotAnInternalDelivery() {
        var request = new MockHttpServletRequest();
        request.addHeader("Host", "app-staging.jausi.at");
        assertThat(controller.receive(tokenForm(), request).getStatusCode().value()).isEqualTo(404);
        verifyNoInteractions(verifier, store);
    }

    @Test
    void forwardedRequestsAreNotInternalDeliveries() {
        for (String name :
                List.of("Forwarded", "X-Forwarded-For", "X-Forwarded-Host", "X-Forwarded-Proto")) {
            var request = internalRequest();
            request.addHeader(name, "test-forwarded-value");
            assertThat(controller.receive(tokenForm(), request).getStatusCode().value())
                    .isEqualTo(404);
        }
        verifyNoInteractions(verifier, store);
    }

    @Test
    void duplicateTokensAreRejectedRatherThanSelectingOne() {
        var data = tokenForm();
        data.add("logout_token", "different-token");
        assertThat(controller.receive(data, internalRequest()).getStatusCode().value())
                .isEqualTo(400);
        verifyNoInteractions(verifier, store);
    }

    @Test
    void queryStringMayNotContainTokensOrOtherValues() {
        var request = internalRequest();
        request.setQueryString("logout_token=unexpected");
        assertThat(controller.receive(tokenForm(), request).getStatusCode().value()).isEqualTo(400);
        verifyNoInteractions(verifier, store);
    }

    @Test
    void extraFormFieldsAndMissingTokenAreRejected() {
        var data = tokenForm();
        data.add("sub", "other-user");
        assertThat(controller.receive(data, internalRequest()).getStatusCode().value())
                .isEqualTo(400);
        assertThat(
                        controller
                                .receive(new LinkedMultiValueMap<>(), internalRequest())
                                .getStatusCode()
                                .value())
                .isEqualTo(400);
        verifyNoInteractions(verifier, store);
    }
}
