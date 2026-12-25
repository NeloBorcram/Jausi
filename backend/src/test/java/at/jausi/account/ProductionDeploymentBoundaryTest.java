package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ProductionDeploymentBoundaryTest {
    @Test
    void productionNeedsAnExactIssuerAndExplicitSeparateApproval() {
        assertThat(
                        IdentityDeployment.approved(
                                "PRODUCTION", "https://auth.jausi.at/realms/jausi", false, false))
                .isEmpty();
        assertThat(
                        IdentityDeployment.approved(
                                "PRODUCTION",
                                "https://auth-staging.jausi.at/realms/jausi",
                                false,
                                true))
                .isEmpty();
        assertThat(
                        IdentityDeployment.approved(
                                "PRODUCTION", "https://auth.jausi.at/realms/jausi", true, true))
                .isEmpty();
        var production =
                IdentityDeployment.approved(
                                "PRODUCTION", "https://auth.jausi.at/realms/jausi", false, true)
                        .orElseThrow();
        assertThat(production.origin().toString()).isEqualTo("http://production-keycloak:8080");
        assertThat(production.forwardedHost()).isEqualTo("auth.jausi.at");
    }

    @Test
    void stagingAndUnknownConfigurationsNeverFallThroughToProduction() {
        assertThat(
                        IdentityDeployment.approved(
                                "STAGING",
                                "https://auth-staging.jausi.at/realms/jausi",
                                true,
                                false))
                .isPresent();
        for (String environment : new String[] {"UNKNOWN", "production", "", "STAGING"}) {
            assertThat(
                            IdentityDeployment.approved(
                                    environment, "https://auth.jausi.at/realms/jausi", false, true))
                    .isEmpty();
        }
    }

    @Test
    void sessionCapabilityRequiresExactlyTheSameGateAsTheMutation() {
        for (boolean enabled : new boolean[] {true, false}) {
            for (boolean approved : new boolean[] {true, false}) {
                assertThat(
                                PersonalSessionRevocationController.permitted(
                                        enabled, "PRODUCTION", false, approved))
                        .isEqualTo(enabled && approved);
                assertThat(
                                PersonalSessionRevocationController.permitted(
                                        enabled, "PRODUCTION", true, approved))
                        .isFalse();
            }
        }
        assertThat(PersonalSessionRevocationController.permitted(true, "PRODUCTION", false))
                .isFalse();
    }
}
