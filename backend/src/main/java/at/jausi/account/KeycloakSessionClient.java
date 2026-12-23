package at.jausi.account;

import java.util.Set;

/** Read-only Keycloak session status. Never trust a stale cached user/session response. */
interface KeycloakSessionClient {
    /** Current target metadata for directory reads; malformed data must throw, not imply USER. */
    DirectoryUser directoryUser(String subject, String email);

    record DirectoryUser(boolean enabled, Set<AppRole> roles) {}

    boolean userEnabled(String subject);

    boolean clientSessionActive(String subject, String sessionId, String clientId);

    Set<AppRole> clientRoles(String subject, String clientId);
}
