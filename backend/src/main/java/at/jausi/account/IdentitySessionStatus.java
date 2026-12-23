package at.jausi.account;

/**
 * An authoritative implementation must confirm the currently active IdP session, issuer, subject,
 * client and enabled user; unavailable or uncertain status must never return true.
 */
interface IdentitySessionStatus {
    boolean isActive(LinkedOidcUser user);
}
