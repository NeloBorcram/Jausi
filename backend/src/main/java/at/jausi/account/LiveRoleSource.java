package at.jausi.account;

import java.util.Set;

/** Authoritative source: must verify current client roles, enabled user and live IdP session. */
interface LiveRoleSource {
    Set<AppRole> currentRoles(LinkedOidcUser user);
}
