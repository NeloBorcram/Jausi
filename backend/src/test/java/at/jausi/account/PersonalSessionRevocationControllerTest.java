package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import at.jausi.web.ApiException;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;

class PersonalSessionRevocationControllerTest {
    private static final String PATH = "/api/account/sessions/revoke-others";
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final PersonalSessionRevocation revocation = mock(PersonalSessionRevocation.class);
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final Account account = new Account("member@example.org", "synthetic-hash");

    @BeforeEach
    void establishAccount() {
        ReflectionTestUtils.setField(account, "id", 42L);
    }

    @Test
    void applicationDefaultsNeverEnableRevocation() {
        new ApplicationContextRunner()
                .withBean(CurrentAccount.class, () -> current)
                .withBean(PersonalSessionRevocation.class, () -> revocation)
                .withUserConfiguration(PersonalSessionRevocationController.class)
                .run(context -> {
                    assertThat(context).hasSingleBean(PersonalSessionRevocationController.class);
                    assertForbidden(context.getBean(PersonalSessionRevocationController.class));
                    verifyNoInteractions(revocation);
                });
    }

    @Test
    void refusesDisabledOrUnverifiedDeploymentBeforeAnyMutation() {
        assertForbidden(
                new PersonalSessionRevocationController(
                        current, revocation, false, "STAGING", true));
        assertForbidden(
                new PersonalSessionRevocationController(
                        current, revocation, true, "PRODUCTION", false));
        assertForbidden(
                new PersonalSessionRevocationController(
                        current, revocation, true, "STAGING", false));
        assertForbidden(
                new PersonalSessionRevocationController(
                        current, revocation, true, "UNKNOWN", true));
        verifyNoInteractions(revocation);
    }

    @Test
    void derivesAccountFromCurrentSessionAndReturnsOnlyConfirmedCount() throws Exception {
        when(current.get()).thenReturn(account);
        when(revocation.revokeOthers(account, request)).thenReturn(2);
        var result = enabled().revoke(Map.of(), request);
        assertThat(result.getHeaders().getCacheControl()).isEqualTo("no-store");
        assertThat(result.getBody().revokedCount()).isEqualTo(2);
        assertThat(JsonMapper.builder().build().writeValueAsString(result.getBody()))
                .isEqualTo("{\"revokedCount\":2}");
        verify(revocation).revokeOthers(account, request);
    }

    @Test
    void rejectsCallerIdentifiersOrUnexpectedBodyWithoutMutation() {
        when(current.get()).thenReturn(account);
        for (String field :
                new String[] {"accountId", "actorId", "sessionId", "sessions", "allDevices"}) {
            assertThatThrownBy(() -> enabled().revoke(Map.of(field, "synthetic-value"), request))
                    .isInstanceOfSatisfying(
                            ApiException.class,
                            error ->
                                    assertThat(error.toResponse().getStatusCode().value())
                                            .isEqualTo(400));
        }
        assertThatThrownBy(() -> enabled().revoke(null, request))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error ->
                                assertThat(error.toResponse().getStatusCode().value())
                                        .isEqualTo(400));
        verifyNoInteractions(revocation);
    }

    @Test
    void missingAuthenticationCannotReachSessionDeletion() {
        when(current.get()).thenThrow(new AuthenticationCredentialsNotFoundException("No session"));
        assertThatThrownBy(() -> enabled().revoke(Map.of(), request))
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
        verifyNoInteractions(revocation);
    }

    @Test
    void uncertainDeletionIsUnavailableWithoutPrivateDetailsOrSuccess() {
        when(current.get()).thenReturn(account);
        when(revocation.revokeOthers(account, request))
                .thenThrow(new IllegalStateException("synthetic-private-session-id"));
        assertThatThrownBy(() -> enabled().revoke(Map.of(), request))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> {
                            assertThat(error.toResponse().getStatusCode().value()).isEqualTo(503);
                            assertThat(error)
                                    .hasMessageNotContaining("synthetic-private-session-id")
                                    .hasNoCause();
                        });
        verify(revocation).revokeOthers(account, request);
    }

    @Test
    void rejectsImpossibleCountsRatherThanClaimingSuccess() {
        when(current.get()).thenReturn(account);
        for (int count : new int[] {-1, 101}) {
            when(revocation.revokeOthers(account, request)).thenReturn(count);
            assertThatThrownBy(() -> enabled().revoke(Map.of(), request))
                    .isInstanceOfSatisfying(
                            ApiException.class,
                            error ->
                                    assertThat(error.toResponse().getStatusCode().value())
                                            .isEqualTo(503));
        }
    }

    @Test
    void postRequiresCsrfAndWithCsrfUsesOnlyTheBoundAccount() throws Exception {
        when(current.get()).thenReturn(account);
        var tokens = new HttpSessionCsrfTokenRepository();
        var filter = new CsrfFilter(tokens);
        // The application SPA accepts the plain CSRF header. Use that handler with the
        // exact same repository for both the stored token and the standalone filter.
        filter.setRequestHandler(new CsrfTokenRequestAttributeHandler());
        var mvc = MockMvcBuilders.standaloneSetup(enabled()).addFilters(filter).build();
        mvc.perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        verifyNoInteractions(revocation);
        var session = new MockHttpSession();
        var tokenRequest = new MockHttpServletRequest();
        tokenRequest.setSession(session);
        var token = tokens.generateToken(tokenRequest);
        tokens.saveToken(token, tokenRequest, new MockHttpServletResponse());
        mvc.perform(
                        post(PATH)
                                .session(session)
                                .header(token.getHeaderName(), "incorrect-token")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{}"))
                .andExpect(status().isForbidden());
        verifyNoInteractions(revocation);
        mvc.perform(
                        post(PATH)
                                .session(session)
                                .header(token.getHeaderName(), token.getToken())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{}"))
                .andExpect(status().isOk());
    }

    private PersonalSessionRevocationController enabled() {
        return new PersonalSessionRevocationController(current, revocation, true, "STAGING", true);
    }

    private void assertForbidden(PersonalSessionRevocationController controller) {
        assertThatThrownBy(() -> controller.revoke(Map.of(), request))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error ->
                                assertThat(error.toResponse().getStatusCode().value())
                                        .isEqualTo(403));
    }
}
