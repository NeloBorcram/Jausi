package at.jausi.account;

/** Read-only Keycloak session status. Never trust a stale cached user/session response. */
interface KeycloakSessionClient {
    boolean userEnabled(String subject);

    boolean clientSessionActive(String subject, String sessionId, String clientId);
}
