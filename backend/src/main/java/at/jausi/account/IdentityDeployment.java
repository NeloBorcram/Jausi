package at.jausi.account;

import java.net.URI;
import java.util.Optional;

/** Fixed deployment endpoints. Selecting an endpoint never grants a user permission. */
public record IdentityDeployment(
        String environment, String issuer, URI origin, String forwardedHost) {
    public IdentityDeployment {
        boolean staging =
                "STAGING".equals(environment)
                        && "https://auth-staging.jausi.at/realms/jausi".equals(issuer)
                        && URI.create("http://staging-keycloak:8080").equals(origin)
                        && "auth-staging.jausi.at".equals(forwardedHost);
        boolean production =
                "PRODUCTION".equals(environment)
                        && "https://auth.jausi.at/realms/jausi".equals(issuer)
                        && URI.create("http://production-keycloak:8080").equals(origin)
                        && "auth.jausi.at".equals(forwardedHost);
        if (!staging && !production)
            throw new IllegalArgumentException("Invalid identity deployment");
    }

    public static Optional<IdentityDeployment> approved(
            String environment,
            String issuer,
            boolean protectedStaging,
            boolean productionApproved) {
        if ("STAGING".equals(environment)
                && protectedStaging
                && "https://auth-staging.jausi.at/realms/jausi".equals(issuer))
            return Optional.of(staging());
        if ("PRODUCTION".equals(environment)
                && !protectedStaging
                && productionApproved
                && "https://auth.jausi.at/realms/jausi".equals(issuer)) {
            return Optional.of(
                    new IdentityDeployment(
                            "PRODUCTION",
                            issuer,
                            URI.create("http://production-keycloak:8080"),
                            "auth.jausi.at"));
        }
        return Optional.empty();
    }

    URI supportOrigin() {
        return URI.create(
                "STAGING".equals(environment)
                        ? "http://staging-admin-support:8080"
                        : "http://production-admin-support:8080");
    }

    static IdentityDeployment staging() {
        return new IdentityDeployment(
                "STAGING",
                "https://auth-staging.jausi.at/realms/jausi",
                URI.create("http://staging-keycloak:8080"),
                "auth-staging.jausi.at");
    }
}
