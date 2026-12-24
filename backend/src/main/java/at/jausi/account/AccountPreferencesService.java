package at.jausi.account;

import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

@Service
class AccountPreferencesService {
    private final AccountRepository accounts;
    private final AccountPreferencesRepository preferences;

    AccountPreferencesService(
            AccountRepository accounts, AccountPreferencesRepository preferences) {
        this.accounts = accounts;
        this.preferences = preferences;
    }

    @Transactional(readOnly = true)
    AccountPreferencesController.Preferences read(long id) {
        return preferences
                .findById(id)
                .map(AccountPreferences::toResponse)
                .orElseGet(() -> AccountPreferencesController.Preferences.empty(true));
    }

    @Transactional
    AccountPreferencesController.Preferences replace(
            long id, AccountPreferencesController.Preferences values, JsonNode body) {
        // Serialize simultaneous saves and account deletion on the existing account row.
        accounts.findByIdForUpdate(id)
                .orElseThrow(() ->
                        new AuthenticationCredentialsNotFoundException("Account no longer exists"));
        AccountPreferencesController.Preferences complete =
                values.preserveMissing(read(id), body);
        if (complete.isEmpty()) {
            preferences.deleteById(id);
            return AccountPreferencesController.Preferences.empty(true);
        }
        return preferences.save(new AccountPreferences(id, complete)).toResponse();
    }
}
