package at.jausi.account;

import java.util.List;
import java.util.Objects;

/** Bind the live lookup to claims from the already verified ID token only. */
final class KeycloakIdentitySessionStatus implements IdentitySessionStatus {
    private final String issuer;
    private final String clientId;
    private final KeycloakSessionClient client;

    KeycloakIdentitySessionStatus(String issuer, String clientId, KeycloakSessionClient client) {
        this.issuer = Objects.requireNonNull(issuer);
        this.clientId = Objects.requireNonNull(clientId);
        this.client = Objects.requireNonNull(client);
    }

    @Override
    public boolean isActive(LinkedOidcUser user) {
        try {
            var binding = binding(user, issuer, clientId);
            return binding != null
                    && client.userEnabled(binding.subject())
                    && client.clientSessionActive(binding.subject(), binding.sid(), clientId);
        } catch (RuntimeException unavailableOrInvalid) {
            // Neither provider response data nor credentials belong in an error or log message.
            return false;
        }
    }

    @Override
    public boolean isAccountEnabled(Account account) {
        try {
            return account != null
                    && account.isLinked()
                    && !issuer.isBlank()
                    && issuer.equals(account.getOidcIssuer())
                    && account.getOidcSubject() != null
                    && validIdentifier(account.getOidcSubject())
                    && client.userEnabled(account.getOidcSubject());
        } catch (RuntimeException unavailableOrInvalid) {
            return false;
        }
    }

    record Binding(String subject, String sid) {}

    static Binding binding(LinkedOidcUser user, String issuer, String clientId) {
        if (issuer.isBlank() || clientId.isBlank()) return null;
        var token = user.getIdToken();
        if (token.getIssuer() == null
                || !issuer.equals(token.getIssuer().toString())
                || !List.of(clientId).equals(token.getAudience())) {
            return null;
        }
        var claims = token.getClaims();
        if (!(claims.get("sub") instanceof String subject)
                || !validIdentifier(subject)
                || !(claims.get("sid") instanceof String sid)
                || !validIdentifier(sid)
                || (claims.containsKey("azp") && !clientId.equals(claims.get("azp")))) {
            return null;
        }
        return new Binding(subject, sid);
    }

    private static boolean validIdentifier(String value) {
        return !value.isBlank()
                && value.length() <= 255
                && value.chars().noneMatch(Character::isISOControl);
    }
}
