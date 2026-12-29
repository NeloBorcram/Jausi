package at.jausi.account;

import at.jausi.web.ApiException;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** Server-side role policy for actual privileged operations; UI permissions are only a preview. */
@Component
public final class CurrentRoles {
    private final CurrentAccount current;
    private final IdentityRoleMapper mapper;
    private final LiveRoleSource live;
    private final PrivilegedAuthentication privileged;

    @Value("${jausi.admin.owner.exempt.subject:}")
    private String ownerExemptSubject = "";

    @Value("${jausi.admin.delegated-v0-enabled:false}")
    private String delegatedAdminMode = "false";

    @Value(
            "${jausi.identity.strict-session-validation:${JAUSI_IDENTITY_STRICT_SESSION_VALIDATION:false}}")
    private String strictSessionValidation = "false";

    CurrentRoles(
            CurrentAccount current,
            IdentityRoleMapper mapper,
            LiveRoleSource live,
            PrivilegedAuthentication privileged) {
        this.current = current;
        this.mapper = mapper;
        this.live = live;
        this.privileged = privileged;
    }

    public Set<AppRole> roles() {
        return sessionRoles(true);
    }

    /** Identity mutations require fresh MFA or the single existing owner exception. */
    public Set<AppRole> sensitiveRoles() {
        return sessionRoles(false);
    }

    private Set<AppRole> sessionRoles(boolean allowDelegated) {
        Account account = current.get();
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes request
                && new NormalView()
                        .enabled(request.getRequest().getSession(false), account.getId())) {
            return Set.of(AppRole.USER);
        }
        return actualRoles(account, allowDelegated);
    }

    /** Only for the explicit, authenticated transition out of normal view. */
    Set<AppRole> unsuppressedRoles() {
        return actualRoles(current.get(), true);
    }

    /** The caller must separately verify the issuing stored session's normal-view marker. */
    Set<AppRole> integrationRoles(Account account) {
        return actualRoles(account, false);
    }

    private Set<AppRole> actualRoles(Account account, boolean allowDelegated) {
        Set<AppRole> basic = Set.of(AppRole.USER);
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null
                || !authentication.isAuthenticated()
                || !(authentication.getPrincipal() instanceof LinkedOidcUser user)
                || !account.getId().equals(user.accountId())
                || !account.isLinked()) {
            return basic;
        }
        try {
            if (!account.matchesIdentity(user.getIssuer().toString(), user.getSubject()))
                return basic;
            Set<AppRole> asserted = mapper.roles(user);
            if (asserted.equals(basic)) return basic;
            boolean fresh = privileged.isFreshMfa(user);
            boolean ownerExempt =
                    !ownerExemptSubject.isBlank()
                            && ownerExemptSubject.equals(user.getSubject())
                            && asserted.contains(AppRole.OWNER);
            boolean delegated =
                    !fresh && !ownerExempt && allowDelegated && delegatedAllowed(account, user);
            if (!fresh && !ownerExempt && !delegated) return basic;
            Set<AppRole> currentRoles = live.currentRoles(user);
            if (currentRoles == null) return basic;
            EnumSet<AppRole> result = EnumSet.copyOf(asserted);
            result.retainAll(currentRoles);
            if (!fresh) {
                result.retainAll(
                        ownerExempt
                                ? Set.of(AppRole.OWNER)
                                : Set.of(AppRole.ADMIN, AppRole.MODERATOR, AppRole.DEV));
            }
            result.add(AppRole.USER);
            return Set.copyOf(result);
        } catch (RuntimeException unavailable) {
            return basic;
        }
    }

    private boolean delegatedAllowed(Account account, LinkedOidcUser user) {
        if (!"true".equals(delegatedAdminMode)
                || !"true".equals(strictSessionValidation)
                || !(live instanceof KeycloakLiveRoleSource)) return false;
        String issuer = user.getIssuer().toString();
        if (!"https://auth-staging.jausi.at/realms/jausi".equals(issuer)
                && !"https://auth.jausi.at/realms/jausi".equals(issuer)) return false;
        if (KeycloakIdentitySessionStatus.binding(user, issuer, "jausi") == null) return false;
        var claims = user.getIdToken().getClaims();
        return Boolean.TRUE.equals(claims.get("email_verified"))
                && claims.get("email") instanceof String email
                && !email.isBlank()
                && Account.normalizeEmail(email).equals(account.getEmail());
    }

    public void requireAny(AppRole... allowed) {
        Set<AppRole> effective = roles();
        if (Arrays.stream(allowed).noneMatch(effective::contains)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
        }
    }
}
