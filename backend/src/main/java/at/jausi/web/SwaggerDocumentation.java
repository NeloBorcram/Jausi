package at.jausi.web;

import at.jausi.account.AppRole;
import at.jausi.account.CurrentAccount;
import at.jausi.account.CurrentRoles;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** Serves the committed contract, not a second generated specification. */
@RestController
class SwaggerDocumentation {
    private static final String STAGING_ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final String WEBJAR = "META-INF/resources/webjars/swagger-ui/5.36.0/";
    private static final Map<String, String> ASSETS =
            Map.of(
                    "swagger-ui-bundle.js", "application/javascript",
                    "swagger-ui.css", "text/css",
                    "init.js", "application/javascript",
                    "openapi.yaml", "application/yaml");

    private final CurrentAccount account;
    private final CurrentRoles roles;
    private final boolean enabled;
    private final boolean identity;

    SwaggerDocumentation(
            CurrentAccount account,
            CurrentRoles roles,
            @Value("${jausi.swagger.enabled:auto}") String setting,
            @Value("${jausi.identity.enabled:false}") boolean identity,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}")
                    String issuer) {
        this.account = account;
        this.roles = roles;
        this.identity = identity;
        // Never infer the environment from a caller-controlled request Host or forwarding header.
        this.enabled =
                "true".equals(setting)
                        || ("auto".equals(setting) && identity && STAGING_ISSUER.equals(issuer));
    }

    @GetMapping({"/swagger", "/swagger/"})
    ResponseEntity<Resource> index() {
        if (!enabled) return ResponseEntity.notFound().build();
        authorize();
        return resource("swagger/index.html", "text/html");
    }

    @GetMapping("/swagger/{asset}")
    ResponseEntity<Resource> asset(@PathVariable String asset) {
        if (!enabled || !ASSETS.containsKey(asset)) return ResponseEntity.notFound().build();
        authorize();
        String root =
                asset.startsWith("swagger-ui-") || asset.equals("swagger-ui.css")
                        ? WEBJAR
                        : "swagger/";
        return resource(root + asset, ASSETS.get(asset));
    }

    private void authorize() {
        // Check the actual account/session, including deletion and strict OIDC validation.
        account.get();
        if (identity) roles.requireAny(AppRole.OWNER, AppRole.ADMIN, AppRole.DEV);
    }

    private static ResponseEntity<Resource> resource(String path, String contentType) {
        Resource value = new ClassPathResource(path);
        if (!value.exists()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .cacheControl(CacheControl.noStore())
                .body(value);
    }
}
