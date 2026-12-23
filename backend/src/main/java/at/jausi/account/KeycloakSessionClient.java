package at.jausi.account;

import java.util.Set;

/** Read-only Keycloak session status. Never trust a stale cached user/session response. */
interface KeycloakSessionClient {
    boolean userEnabled(String subject);

    boolean clientSessionActive(String subject, String sessionId, String clientId);

    Set<AppRole> clientRoles(String subject, String clientId);
}
