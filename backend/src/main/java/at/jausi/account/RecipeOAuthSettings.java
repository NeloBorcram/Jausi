package at.jausi.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;

/** Explicit pre-registered, public PKCE client; never infer issuer from request headers. */
@Component
public final class RecipeOAuthSettings {
    public static final String OFFLINE = "offline_access";
    public static final String MCP = "/api/v1/external/mcp";
    public static final String METADATA = "/.well-known/oauth-protected-resource";
    public static final String AUTHORIZATION_SERVER = "/.well-known/oauth-authorization-server";
    private final boolean enabled;
    private final boolean refreshEnabled;
    private final String issuer;
    private final String clientId;
    private final String redirectUri;
    private final List<String> scopes;
    private final List<String> resourceScopes;

    RecipeOAuthSettings(
            @Value("${jausi.recipe-import.enabled:false}") boolean imports,
            @Value("${jausi.recipe-integration.external-enabled:false}") boolean external,
            @Value("${jausi.recipe-integration.oauth-enabled:false}") boolean oauth,
            @Value("${jausi.recipe-integration.oauth-refresh-enabled:false}") boolean refresh,
            @Value("${jausi.recipe-integration.oauth-issuer:}") String issuer,
            @Value("${jausi.recipe-integration.oauth-client-id:}") String clientId,
            @Value("${jausi.recipe-integration.oauth-redirect-uri:}") String redirectUri,
            @Value("${jausi.recipe-integration.catalog-enabled:false}") boolean catalog) {
        enabled = imports && external && oauth;
        refreshEnabled = enabled && refresh;
        this.issuer = issuer;
        this.clientId = clientId;
        this.redirectUri = redirectUri;
        if (enabled
                && (!validHttps(issuer, true)
                        || !validHttps(redirectUri, false)
                        || !clientId.matches("[A-Za-z0-9._~-]{1,128}"))) {
            throw new IllegalStateException(
                    "Recipe OAuth requires an exact HTTPS issuer, callback and public client ID.");
        }
        List<String> available =
                new ArrayList<>(
                        List.of(
                                RecipeIntegrationAccess.INGREDIENTS,
                                RecipeIntegrationAccess.READ,
                                RecipeIntegrationAccess.WRITE));
        if (catalog) available.add(RecipeIntegrationAccess.PROPOSE);
        resourceScopes = List.copyOf(available);
        if (refreshEnabled) available.add(OFFLINE);
        scopes = List.copyOf(available);
    }

    private static boolean validHttps(String value, boolean origin) {
        try {
            URI uri = URI.create(value);
            return "https".equals(uri.getScheme())
                    && uri.getHost() != null
                    && uri.getRawUserInfo() == null
                    && uri.getRawQuery() == null
                    && uri.getRawFragment() == null
                    && uri.getPort() != 0
                    && uri.getPort() <= 65535
                    && !value.contains("\\")
                    && (!origin || uri.getRawPath().isEmpty());
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    public boolean enabled() {
        return enabled;
    }

    boolean refreshEnabled() {
        return refreshEnabled;
    }

    List<String> resourceScopes() {
        return resourceScopes;
    }

    String issuer() {
        return issuer;
    }

    String clientId() {
        return clientId;
    }

    String redirectUri() {
        return redirectUri;
    }

    List<String> scopes() {
        return scopes;
    }

    String resource() {
        return issuer + MCP;
    }

    public String challenge() {
        return enabled ? "Bearer resource_metadata=\"" + issuer + METADATA + MCP + "\"" : "Bearer";
    }
}
