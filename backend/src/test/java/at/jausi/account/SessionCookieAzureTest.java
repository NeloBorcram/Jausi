package at.jausi.account;

import static at.jausi.support.SessionCookies.assertValidFor30Minutes;
import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

/** US-24 AK 4 in production: the issued and re-issued session cookie stays Secure (docs/api.md). */
@ApiTest
@ActiveProfiles("azure")
class SessionCookieAzureTest {
    @LocalServerPort int port;

    @Test
    void issuedAndReissuedCookieIsSecureAndOutlivesTheBrowser() {
        ApiClient client = new ApiClient(port);
        ApiResponse registration =
                client.post(
                        "/api/account",
                        credentials(TestAccount.uniqueEmail(), TestAccount.DEFAULT_PASSWORD));
        assertThat(registration.status()).as(registration.toString()).isEqualTo(201);

        assertThat(assertValidFor30Minutes(registration, client)).containsIgnoringCase("; Secure");
        assertThat(assertValidFor30Minutes(client.get("/api/session"), client))
                .containsIgnoringCase("; Secure");
    }
}
