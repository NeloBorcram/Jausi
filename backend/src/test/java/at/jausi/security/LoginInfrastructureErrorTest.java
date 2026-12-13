package at.jausi.security;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * Issue #34: a failing user store is not a wrong password and must not count as a failed attempt.
 */
@ApiTest
class LoginInfrastructureErrorTest {
    @LocalServerPort int port;
    @MockitoSpyBean UserDetailsService userDetailsService;

    @Test
    void infrastructureErrorsDuringAuthenticationDoNotCountAsFailedLogins() {
        TestAccount account = TestAccount.register(port);
        Mockito.doThrow(new QueryTimeoutException("database unavailable"))
                .when(userDetailsService)
                .loadUserByUsername(anyString());
        try {
            for (int i = 0; i < 5; i++) {
                ApiResponse response =
                        new ApiClient(port)
                                .post(
                                        "/api/session",
                                        credentials(account.email(), account.password()));
                assertThat(response.status())
                        .as("error %d: %s", i + 1, response)
                        .isGreaterThanOrEqualTo(500);
            }
        } finally {
            Mockito.reset(userDetailsService);
        }

        ApiResponse response =
                new ApiClient(port)
                        .post("/api/session", credentials(account.email(), account.password()));
        assertThat(response.status())
                .as("the correct password works once the error is gone: %s", response)
                .isEqualTo(200);
    }
}
