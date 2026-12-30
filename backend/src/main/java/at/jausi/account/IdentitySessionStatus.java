package at.jausi.account;

/**
 * An authoritative implementation must confirm the currently active IdP session, issuer, subject,
 * client and enabled user; unavailable or uncertain status must never return true.
 */
interface IdentitySessionStatus {
    boolean isActive(LinkedOidcUser user);

    /**
     * Offline grants require an authoritative current user lookup, not an expired browser session.
     */
    default boolean isAccountEnabled(Account account) {
        return false;
    }
}
