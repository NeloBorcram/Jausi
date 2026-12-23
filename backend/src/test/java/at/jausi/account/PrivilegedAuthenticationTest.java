package at.jausi.account;

import static at.jausi.account.IdentityRoleMapperTest.user;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

/**
 * Exact trusted Keycloak ACR/AMR plus a recent authentication, not role names or provider claims.
 */
class PrivilegedAuthenticationTest {
    private final Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(1);
    private final PrivilegedAuthentication policy =
            new PrivilegedAuthentication(Clock.fixed(now, ZoneOffset.UTC));

    @Test
    void localOtpAndCorrectAssuranceWithinFiveMinutesAreRequired() {
        assertThat(policy.isFreshMfa(user(proof("2", List.of("pwd", "otp"), now)))).isTrue();
        assertThat(policy.isFreshMfa(user(proof("2", List.of("otp"), now.minusSeconds(300)))))
                .isTrue();
        assertThat(policy.isFreshMfa(user(proof("2", List.of("otp"), now.minusSeconds(301)))))
                .isFalse();
    }

    @Test
    void missingMalformedFutureOrUpstreamOnlyAssuranceFailsClosed() {
        assertThat(policy.isFreshMfa(user(Map.of()))).isFalse();
        assertThat(policy.isFreshMfa(user(proof("1", List.of("otp"), now)))).isFalse();
        assertThat(policy.isFreshMfa(user(proof(2, List.of("otp"), now)))).isFalse();
        assertThat(policy.isFreshMfa(user(proof("2", List.of("mfa"), now)))).isFalse();
        assertThat(policy.isFreshMfa(user(proof("2", "otp", now)))).isFalse();
        assertThat(policy.isFreshMfa(user(proof("2", List.of("otp", 123), now)))).isFalse();
        assertThat(policy.isFreshMfa(user(proof("2", List.of("otp"), now.plusSeconds(1)))))
                .isFalse();
        assertThat(
                        policy.isFreshMfa(
                                user(
                                        Map.of(
                                                "acr",
                                                "2",
                                                "amr",
                                                List.of("otp"),
                                                "auth_time",
                                                "bad"))))
                .isFalse();
    }

    @Test
    void userInfoCannotSupplyMissingTrustedProof() {
        Map<String, Object> userInfo = new java.util.HashMap<>(proof("2", List.of("otp"), now));
        userInfo.put("sub", "subject-test");
        assertThat(policy.isFreshMfa(user(Map.of(), new OidcUserInfo(userInfo)))).isFalse();
    }

    private static Map<String, Object> proof(Object acr, Object amr, Instant authenticatedAt) {
        return Map.of("acr", acr, "amr", amr, "auth_time", authenticatedAt.getEpochSecond());
    }
}
