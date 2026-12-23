package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Only validated ID-token client roles are authoritative; broad/merged claims are not. */
class IdentityRoleMapperTest {
    static final String ISSUER = "https://identity.example.org/realms/test";
    static final String CLIENT = "jausi-test";
    private final IdentityRoleMapper mapper = new IdentityRoleMapper(ISSUER, CLIENT);

    @Test
    void missingAndUnknownRolesDefaultToUser() {
        assertThat(mapper.roles(user(Map.of()))).containsExactly(AppRole.USER);
        assertThat(mapper.roles(user(clientRoles(List.of("admin", "SUPERUSER", "ROLE_OWNER")))))
                .containsExactly(AppRole.USER);
    }

    @Test
    void onlyExactKnownClientRolesAreAddedWithoutImplicitInheritance() {
        assertThat(mapper.roles(user(clientRoles(List.of("DEV")))))
                .containsExactlyInAnyOrder(AppRole.USER, AppRole.DEV);
        assertThat(mapper.roles(user(clientRoles(List.of("OWNER", "ADMIN", "MODERATOR")))))
                .containsExactlyInAnyOrder(
                        AppRole.USER, AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR);
    }

    @Test
    void rolesOfAnotherClientOrRealmCannotGrantPrivileges() {
        Map<String, Object> claims =
                Map.of(
                        "resource_access",
                                Map.of("another-client", Map.of("roles", List.of("OWNER"))),
                        "realm_access", Map.of("roles", List.of("ADMIN")),
                        "roles", List.of("MODERATOR"));
        assertThat(mapper.roles(user(claims))).containsExactly(AppRole.USER);
    }

    @Test
    void untrustedUserInfoAndSpringAuthoritiesCannotGrantPrivileges() {
        OidcUser user =
                user(
                        Map.of(),
                        new OidcUserInfo(
                                Map.of(
                                        "sub",
                                        "subject-test",
                                        "resource_access",
                                        clientRolesInner(List.of("OWNER")))));
        assertThat(mapper.roles(user)).containsExactly(AppRole.USER);
    }

    @Test
    void malformedClientRoleClaimFailsClosed() {
        assertThat(mapper.roles(user(Map.of("resource_access", "ADMIN"))))
                .containsExactly(AppRole.USER);
        assertThat(mapper.roles(user(clientRoles("OWNER")))).containsExactly(AppRole.USER);
        assertThat(mapper.roles(user(clientRoles(List.of("OWNER", 123)))))
                .containsExactly(AppRole.USER);
    }

    @Test
    void wrongIssuerAndAudienceCannotGrantPrivilegesEvenWithMatchingClaimPath() {
        Map<String, Object> wrongIssuer = new HashMap<>(clientRoles(List.of("OWNER")));
        wrongIssuer.put("iss", "https://other.example.org/realms/test");
        Map<String, Object> wrongAudience = new HashMap<>(clientRoles(List.of("OWNER")));
        wrongAudience.put("aud", List.of("another-client"));
        assertThat(mapper.roles(user(wrongIssuer))).containsExactly(AppRole.USER);
        assertThat(mapper.roles(user(wrongAudience))).containsExactly(AppRole.USER);
    }

    static Map<String, Object> clientRoles(Object roles) {
        return Map.of("resource_access", clientRolesInner(roles));
    }

    private static Map<String, Object> clientRolesInner(Object roles) {
        return Map.of(CLIENT, Map.of("roles", roles));
    }

    static OidcUser user(Map<String, Object> additionalClaims) {
        return user(additionalClaims, null);
    }

    static OidcUser user(Map<String, Object> additionalClaims, OidcUserInfo info) {
        Instant now = Instant.now();
        Map<String, Object> claims = new HashMap<>();
        claims.put("iss", ISSUER);
        claims.put("sub", "subject-test");
        claims.put("aud", List.of(CLIENT));
        claims.put("email", "rbac@example.org");
        claims.put("email_verified", true);
        claims.putAll(additionalClaims);
        OidcIdToken idToken = new OidcIdToken("test-id-token", now, now.plusSeconds(600), claims);
        // Deliberately adversarial framework authority: never trust it for application roles.
        List<SimpleGrantedAuthority> authorities =
                List.of(new SimpleGrantedAuthority("ROLE_OWNER"));
        return new DefaultOidcUser(authorities, idToken, info);
    }
}
