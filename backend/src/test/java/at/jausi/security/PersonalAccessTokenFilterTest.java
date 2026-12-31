package at.jausi.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import at.jausi.account.PersonalAccessTokenService;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

class PersonalAccessTokenFilterTest {
    private static final String TOKEN = "jp_" + "A".repeat(43);
    private final PersonalAccessTokenService service = mock(PersonalAccessTokenService.class);
    private final PersonalAccessTokenSecurityConfiguration.TokenFilter filter =
            new PersonalAccessTokenSecurityConfiguration.TokenFilter(
                    service, JsonMapper.builder().build());

    @Test
    void proxyHeaderAuthenticatesWithOnlyGrantedAccountAndScope() throws Exception {
        when(service.authenticate(TOKEN))
                .thenReturn(
                        new PersonalAccessTokenService.Authorization(
                                17, List.of("ingredients:read")));
        var request = new MockHttpServletRequest("GET", "/api/ingredients");
        request.addHeader("X-Jausi-PAT", TOKEN);
        var response = new MockHttpServletResponse();
        var called = new AtomicBoolean();
        filter.doFilter(
                request,
                response,
                (req, res) -> {
                    called.set(true);
                    assertThat(
                                    SecurityContextHolder.getContext()
                                            .getAuthentication()
                                            .getPrincipal())
                            .isEqualTo(new PersonalAccessTokenService.Principal(17));
                    assertThat(
                                    SecurityContextHolder.getContext()
                                            .getAuthentication()
                                            .getAuthorities())
                            .isEmpty();
                });
        assertThat(called).isTrue();
        assertThat(response.getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        assertThat(request.getSession(false)).isNull();
    }

    @Test
    void standardBearerCannotUseUnscopedWriteOrAdministrativeEndpoint() throws Exception {
        when(service.authenticate(TOKEN))
                .thenReturn(
                        new PersonalAccessTokenService.Authorization(
                                17, List.of("ingredients:read")));
        for (String path : List.of("/api/pantry/1", "/api/admin/personal-access-tokens")) {
            var request = new MockHttpServletRequest("POST", path);
            request.addHeader("Authorization", "Bearer " + TOKEN);
            var response = new MockHttpServletResponse();
            filter.doFilter(
                    request,
                    response,
                    (req, res) -> {
                        throw new AssertionError("Denied token reached handler");
                    });
            assertThat(response.getStatus()).isEqualTo(403);
        }
    }

    @Test
    void ambiguousCredentialsFailClosedWithoutSessionFallback() throws Exception {
        when(service.authenticate(null))
                .thenThrow(new AuthenticationCredentialsNotFoundException("Invalid"));
        var request = new MockHttpServletRequest("GET", "/api/ingredients");
        request.addHeader("Authorization", "Bearer " + TOKEN);
        request.addHeader("X-Jausi-PAT", TOKEN);
        var response = new MockHttpServletResponse();
        filter.doFilter(
                request,
                response,
                (req, res) -> {
                    throw new AssertionError("Ambiguous credentials reached handler");
                });
        assertThat(response.getStatus()).isEqualTo(401);
    }
}
