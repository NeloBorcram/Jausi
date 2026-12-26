package at.jausi.account;

import at.jausi.feature.VerifiedBetaRecipient;
import java.util.Optional;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Reuse the private reader client; neither SMTP nor the app receives admin write credentials. */
@Component
class KeycloakVerifiedBetaRecipient implements VerifiedBetaRecipient {
    private final AccountRepository accounts;
    private final ObjectProvider<KeycloakSessionClient> reader;
    private final String issuer;

    KeycloakVerifiedBetaRecipient(
            AccountRepository accounts,
            ObjectProvider<KeycloakSessionClient> reader,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}")
                    String issuer) {
        this.accounts = accounts;
        this.reader = reader;
        this.issuer = issuer;
    }

    @Override
    public Optional<String> find(long accountId) {
        if (accountId <= 0
                || !("https://auth-staging.jausi.at/realms/jausi".equals(issuer)
                        || "https://auth.jausi.at/realms/jausi".equals(issuer))) {
            return Optional.empty();
        }
        try {
            var identity = reader.getIfAvailable();
            if (identity == null) return Optional.empty();
            var local = accounts.adminTarget(accountId, issuer);
            if (local.isEmpty()) return Optional.empty();
            var candidate = local.get();
            if (candidate.accountId() != accountId
                    || candidate.email() == null
                    || candidate.email().isBlank()
                    || !candidate.email().equals(Account.normalizeEmail(candidate.email()))) {
                return Optional.empty();
            }
            // directoryUser checks current provider ID, email equality, emailVerified and service
            // account exclusion before returning enabled/roles; never infer verification locally.
            var result = identity.directoryUser(candidate.subject(), candidate.email());
            if (result == null
                    || !result.enabled()
                    || result.roles() == null
                    || !local.equals(accounts.adminTarget(accountId, issuer))) {
                return Optional.empty();
            }
            return Optional.of(candidate.email());
        } catch (RuntimeException unavailable) {
            return Optional.empty();
        }
    }
}
