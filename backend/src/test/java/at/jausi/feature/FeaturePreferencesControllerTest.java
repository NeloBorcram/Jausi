package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import at.jausi.account.CurrentAccount;
import at.jausi.web.ApiError;
import at.jausi.web.ApiException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import tools.jackson.databind.json.JsonMapper;

/** Executable MVC boundary with real CSRF filtering; full Spring/DB security remains in ApiTest. */
class FeaturePreferencesControllerTest {
    private static final String PATH = "/api/account/feature-preferences";
    private static final String FEATURE = "developer-preview";
    private static final String VALID = "{\"feature\":\"developer-preview\",\"enabled\":false}";
    private final CurrentAccount current = mock(CurrentAccount.class);
    private final FeaturePreferencesService preferences = mock(FeaturePreferencesService.class);
    private final HttpSessionCsrfTokenRepository tokens = new HttpSessionCsrfTokenRepository();
    private final JsonMapper json = JsonMapper.builder().build();
    private MockMvc mvc;

    @BeforeEach
    void boundary() {
        when(current.id()).thenReturn(41L);
        var filter = new CsrfFilter(tokens);
        filter.setRequestHandler(new CsrfTokenRequestAttributeHandler());
        mvc =
                MockMvcBuilders.standaloneSetup(
                                new FeaturePreferencesController(current, preferences))
                        .setControllerAdvice(new BoundaryErrors())
                        .addFilters(filter)
                        .build();
    }

    @Test
    void getUsesCurrentSessionAndReturnsOnlyUncachedRegisteredControls() throws Exception {
        when(preferences.read()).thenReturn(snapshot(true));
        var result =
                mvc.perform(get(PATH).header("X-Jausi-Tier", "FULL").header("X-Jausi-Actor", "999"))
                        .andExpect(status().isOk())
                        .andReturn();
        assertThat(result.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(json.readTree(result.getResponse().getContentAsString()))
                .isEqualTo(
                        json.readTree(
                                "{\"tier\":\"FULL\",\"features\":[{\"key\":\"developer-preview\",\"visibility\":\"VISIBLE_TOGGLEABLE\",\"enabled\":true}]}"));
        verify(current, times(2)).id();
        verify(preferences).read();
        verifyNoMoreInteractions(preferences);
    }

    @Test
    void disabledSnapshotStillReturnsNoStoreAndNoFeatureNames() throws Exception {
        when(preferences.read())
                .thenReturn(new FeaturePreferencesService.Snapshot(null, List.of()));
        var result = mvc.perform(get(PATH)).andExpect(status().isOk()).andReturn();
        assertThat(result.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(json.readTree(result.getResponse().getContentAsString()))
                .isEqualTo(json.readTree("{\"tier\":null,\"features\":[]}"));
    }

    @Test
    void patchRequiresCsrfAndPassesOnlyValidatedFeatureAndBoolean() throws Exception {
        when(preferences.change(FEATURE, false)).thenReturn(snapshot(false));
        mvc.perform(patch(PATH).contentType(MediaType.APPLICATION_JSON).content(VALID))
                .andExpect(status().isForbidden());
        verifyNoInteractions(preferences);
        var result = mvc.perform(securedPatch(VALID)).andExpect(status().isOk()).andReturn();
        assertThat(result.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
        assertThat(
                        json.readTree(result.getResponse().getContentAsString())
                                .path("features")
                                .get(0)
                                .path("enabled")
                                .asBoolean())
                .isFalse();
        verify(preferences).change(FEATURE, false);
        verifyNoMoreInteractions(preferences);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "null",
                "[]",
                "true",
                "{\"enabled\":false}",
                "{\"feature\":\"developer-preview\"}",
                "{\"feature\":\"developer-preview\",\"enabled\":\"false\"}",
                "{\"feature\":\"developer-preview\",\"enabled\":null}",
                "{\"feature\":\"developer-preview\",\"enabled\":0}",
                "{\"feature\":\"inventory-detailed\",\"enabled\":true}",
                "{\"feature\":\"admin-console\",\"enabled\":true}",
                "{\"feature\":\"developer-preview\",\"enabled\":true,\"actorId\":999}",
                "{\"feature\":\"developer-preview\",\"enabled\":true,\"tier\":\"FULL\"}",
                "{\"feature\":\"developer-preview\",\"enabled\":true,\"role\":\"OWNER\"}"
            })
    void malformedOrPrivilegeBearingBodyNeverReachesService(String body) throws Exception {
        mvc.perform(securedPatch(body)).andExpect(status().isBadRequest());
        verifyNoInteractions(preferences);
    }

    @Test
    void malformedJsonAndWrongMethodDoNotReachService() throws Exception {
        mvc.perform(securedPatch("{not-json")).andExpect(status().isBadRequest());
        mvc.perform(
                        securedPatch(VALID)
                                .with(request -> {
                                    request.setMethod("POST");
                                    return request;
                                }))
                .andExpect(status().isMethodNotAllowed());
        verifyNoInteractions(preferences);
    }

    @Test
    void missingSessionCannotReadOrChangePreferences() throws Exception {
        when(current.id()).thenThrow(new AuthenticationCredentialsNotFoundException("No session"));
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mvc.perform(securedPatch(VALID)).andExpect(status().isUnauthorized());
        verifyNoInteractions(preferences);
    }

    @Test
    void changedBindingAfterReadOrWriteCannotPublishAnotherAccountsSnapshot() throws Exception {
        when(preferences.read()).thenReturn(snapshot(true));
        when(current.id()).thenReturn(41L, 99L);
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        when(preferences.change(FEATURE, false)).thenReturn(snapshot(false));
        when(current.id()).thenReturn(41L, 99L);
        mvc.perform(securedPatch(VALID)).andExpect(status().isUnauthorized());
    }

    private MockHttpServletRequestBuilder securedPatch(String body) {
        var session = new MockHttpSession();
        var tokenRequest = new MockHttpServletRequest();
        tokenRequest.setSession(session);
        var token = tokens.generateToken(tokenRequest);
        tokens.saveToken(token, tokenRequest, new MockHttpServletResponse());
        return patch(PATH)
                .session(session)
                .header(token.getHeaderName(), token.getToken())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    private static FeaturePreferencesService.Snapshot snapshot(boolean enabled) {
        return new FeaturePreferencesService.Snapshot(
                "FULL",
                List.of(
                        new FeaturePreferencesService.Control(
                                FEATURE, "VISIBLE_TOGGLEABLE", enabled)));
    }

    // Only formats expected controller failures for this standalone MVC test.
    // The full security filter chain and application advice are exercised by ApiTest.
    @RestControllerAdvice
    static class BoundaryErrors {
        @ExceptionHandler(ApiException.class)
        ResponseEntity<ApiError> api(ApiException error) {
            return error.toResponse();
        }

        @ExceptionHandler(AuthenticationException.class)
        ResponseEntity<ApiError> authentication() {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(ApiError.of("UNAUTHENTICATED", null, null));
        }
    }
}
