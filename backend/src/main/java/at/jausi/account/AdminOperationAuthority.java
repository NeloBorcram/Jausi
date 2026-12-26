package at.jausi.account;

import at.jausi.account.AdminActionCoordinator.Authority;
import at.jausi.account.AdminActionCoordinator.Observation;
import at.jausi.account.AdminIdentityMutation.TargetAuthority;
import at.jausi.account.AdminIdentityMutation.TargetState;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.EnumSet;
import java.util.HexFormat;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/** Dormant staging authority. Reobserved by the coordinator after acquiring the realm slot. */
final class AdminOperationAuthority implements Authority {
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";
    private static final Pattern SUBJECT = Pattern.compile("[A-Za-z0-9_-]{1,255}");

    private final String issuer;
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final TargetAuthority reader;

    AdminOperationAuthority(CurrentAccount current, CurrentRoles roles, TargetAuthority reader) {
        this(current, roles, reader, ISSUER);
    }

    AdminOperationAuthority(
            CurrentAccount current, CurrentRoles roles, TargetAuthority reader, String issuer) {
        if (!ISSUER.equals(issuer) && !"https://auth.jausi.at/realms/jausi".equals(issuer))
            throw new IllegalArgumentException("Invalid administrative issuer");
        this.issuer = issuer;
        this.current = Objects.requireNonNull(current);
        this.roles = Objects.requireNonNull(roles);
        this.reader = Objects.requireNonNull(reader);
    }

    @Override
    public Observation observe(long actorId, long targetId) {
        if (actorId <= 0 || targetId <= 0 || actorId == targetId) throw unavailable();
        try {
            Account actorAccount = current.get();
            if (!boundAccount(actorAccount, actorId)) throw unavailable();
            Set<AppRole> before = roleSnapshot(roles.sensitiveRoles());
            // Do not access administrative target state without verified elevated session roles.
            if (!before.contains(AppRole.ADMIN) && !before.contains(AppRole.OWNER))
                throw unavailable();

            TargetState target = reader.read(targetId);
            TargetState actor = reader.read(actorId);
            if (!validState(target, targetId)
                    || !validState(actor, actorId)
                    || !actor.enabled()
                    || actor.noActiveSessions()
                    || !actorAccount.matchesIdentity(issuer, actor.subject())
                    || actor.subject().equals(target.subject())
                    || actor.bindingDigest().equals(target.bindingDigest())) {
                throw unavailable();
            }

            // Narrow roles across the observations; neither a new provider grant nor a session
            // role lost during the read can authorize this operation.
            EnumSet<AppRole> effectiveRoles = EnumSet.copyOf(before);
            effectiveRoles.retainAll(actor.roles());
            effectiveRoles.retainAll(roleSnapshot(roles.sensitiveRoles()));
            Account after = current.get();
            if (!boundAccount(after, actorId) || !after.matchesIdentity(issuer, actor.subject())) {
                throw unavailable();
            }

            // Self-targeting is forbidden. When owner removal is permitted, the different,
            // enabled actor with fresh effective OWNER proof survives it. Count only these
            // observed identities, not an asserted total of all owners in the realm.
            int confirmedOwners = effectiveRoles.contains(AppRole.OWNER) ? 1 : 0;
            if (target.enabled() && target.roles().contains(AppRole.OWNER)) confirmedOwners++;

            return new Observation(
                    actorId,
                    effectiveRoles,
                    targetId,
                    target.roles(),
                    target.enabled(),
                    confirmedOwners,
                    target.bindingDigest());
        } catch (RuntimeException failed) {
            // Provider details, identifiers and credentials do not escape this boundary.
            throw unavailable();
        }
    }

    private static Set<AppRole> roleSnapshot(Set<AppRole> value) {
        Set<AppRole> snapshot = value == null ? Set.of() : Set.copyOf(value);
        if (!snapshot.contains(AppRole.USER)) throw unavailable();
        return snapshot;
    }

    private static boolean boundAccount(Account account, long id) {
        return account != null && Objects.equals(account.getId(), id) && account.isLinked();
    }

    private boolean validState(TargetState state, long id) {
        return state != null
                && state.targetId() == id
                && state.subject() != null
                && SUBJECT.matcher(state.subject()).matches()
                && digest(state.subject()).equals(state.bindingDigest())
                && state.roles() != null
                && state.roles().contains(AppRole.USER);
    }

    private String digest(String subject) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(
                                            (issuer + "\n" + subject)
                                                    .getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException unavailable) {
            throw unavailable();
        }
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Administrative authority unavailable");
    }
}
