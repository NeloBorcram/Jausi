package at.jausi.account;

import java.net.URI;
import java.util.Objects;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Staging-only support operation contract. Not a Spring bean. A caller must first authorize the
 * bound target and persist the intent; a 204 is only acknowledgement, not verified success.
 */
// https://www.keycloak.org/docs-api/latest/rest-api/
final class KeycloakSupportClient {
    private static final URI STAGING = URI.create("http://staging-keycloak:8080");
    private static final String USERS = "/admin/realms/jausi/users/";
    private static final Pattern SUBJECT = Pattern.compile("[A-Za-z0-9_-]{1,255}");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9._~+/-]+=*");

    @FunctionalInterface
    interface Transport {
        int request(URI endpoint, String method, String authorization, String jsonBody);
    }

    private final URI origin;
    private final Supplier<String> tokenSource;
    private final Transport transport;

    KeycloakSupportClient(URI origin, Supplier<String> tokenSource, Transport transport) {
        if (!STAGING.toString().equals(Objects.toString(origin, ""))) {
            throw new IllegalArgumentException("Invalid private staging origin");
        }
        this.origin = STAGING;
        this.tokenSource = Objects.requireNonNull(tokenSource);
        this.transport = Objects.requireNonNull(transport);
    }

    KeycloakSupportClient(
            IdentityDeployment deployment, Supplier<String> tokenSource, Transport transport) {
        this.origin = Objects.requireNonNull(deployment).origin();
        this.tokenSource = Objects.requireNonNull(tokenSource);
        this.transport = Objects.requireNonNull(transport);
    }

    /** Hosted runtime uses the isolated support interface, not a Keycloak write credential. */
    KeycloakSupportClient(
            IdentityDeployment deployment,
            Supplier<String> tokenSource,
            Transport transport,
            boolean gateway) {
        this.origin = gateway ? deployment.supportOrigin() : deployment.origin();
        this.tokenSource = Objects.requireNonNull(tokenSource);
        this.transport = Objects.requireNonNull(transport);
    }

    void setEnabled(String subject, boolean enabled) {
        request(subject, "", "PUT", "{\"enabled\":" + enabled + "}");
    }

    void sendVerificationEmail(String subject) {
        request(subject, "/send-verify-email", "PUT", null);
    }

    void sendPasswordResetEmail(String subject) {
        request(subject, "/execute-actions-email", "PUT", "[\"UPDATE_PASSWORD\"]");
    }

    void logoutAllSessions(String subject) {
        request(subject, "/logout", "POST", null);
    }

    private void request(String subject, String suffix, String method, String jsonBody) {
        if (subject == null || !SUBJECT.matcher(subject).matches()) {
            throw new IllegalArgumentException("Invalid linked identity");
        }
        try {
            String token = tokenSource.get();
            if (token == null || token.length() > 16384 || !TOKEN.matcher(token).matches()) {
                throw unavailable();
            }
            if (transport.request(
                            origin.resolve(USERS + subject + suffix),
                            method,
                            "Bearer " + token,
                            jsonBody)
                    != 204) {
                throw unavailable();
            }
        } catch (RuntimeException failed) {
            // Do not leak credentials, target identifiers or provider response data.
            // Ambiguous outcomes remain pending; never retry the external write here.
            throw unavailable();
        }
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Support operation not acknowledged");
    }
}
