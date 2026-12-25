package at.jausi.account;

import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.util.Objects;
import java.util.function.Predicate;
import java.util.function.Supplier;

/** No redirects, retries or response bodies; absence must be confirmed authoritatively. */
final class PrivateIdentityDeletionClient implements LinkedAccountDeletion.IdentityRemoval {
    interface Transport {
        int request(URI endpoint, String method, String bearer);
    }

    private final IdentityDeployment deployment;
    private final Supplier<String> tokens;
    private final Predicate<LinkedAccountDeletion.Target> eligible;
    private final Transport transport;

    PrivateIdentityDeletionClient(
            IdentityDeployment deployment,
            Supplier<String> tokens,
            Predicate<LinkedAccountDeletion.Target> eligible,
            Transport transport) {
        this.deployment = Objects.requireNonNull(deployment);
        this.tokens = Objects.requireNonNull(tokens);
        this.eligible = Objects.requireNonNull(eligible);
        this.transport = Objects.requireNonNull(transport);
    }

    @Override
    public boolean removeAndConfirmAbsent(LinkedAccountDeletion.Target target) {
        if (!deployment.issuer().equals(target.issuer())
                || target.subject() == null
                || !target.subject().matches("[A-Za-z0-9_-]{1,255}")) return false;
        String token = tokens.get();
        if (token == null || token.length() > 16384 || !token.matches("[A-Za-z0-9._~+/-]+=*"))
            return false;
        URI endpoint = deployment.origin().resolve("/admin/realms/jausi/users/" + target.subject());
        String bearer = "Bearer " + token;
        int before = transport.request(endpoint, "GET", bearer);
        if (before == 404) return true;
        if (before != 200 || !eligible.test(target)) return false;
        int removed = transport.request(endpoint, "DELETE", bearer);
        return (removed == 204 || removed == 404)
                && transport.request(endpoint, "GET", bearer) == 404;
    }

    static Transport network(IdentityDeployment deployment) {
        return (endpoint, method, bearer) -> {
            if (!endpoint.toString().startsWith(deployment.origin() + "/admin/realms/jausi/users/")
                    || endpoint.getRawQuery() != null
                    || endpoint.getRawFragment() != null
                    || endpoint.getRawUserInfo() != null
                    || !("GET".equals(method) || "DELETE".equals(method)))
                throw new IllegalStateException("Invalid deletion endpoint");
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) endpoint.toURL().openConnection(Proxy.NO_PROXY);
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(1000);
                connection.setReadTimeout(2000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Authorization", bearer);
                connection.setRequestProperty("X-Forwarded-Proto", "https");
                connection.setRequestProperty("X-Forwarded-Port", "443");
                connection.setRequestProperty("X-Forwarded-Host", deployment.forwardedHost());
                connection.setRequestMethod(method);
                return connection.getResponseCode();
            } catch (Exception unavailable) {
                throw new IllegalStateException("Identity deletion unavailable");
            } finally {
                if (connection != null) connection.disconnect();
            }
        };
    }
}
