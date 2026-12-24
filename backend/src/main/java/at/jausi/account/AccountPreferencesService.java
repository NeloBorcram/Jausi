package at.jausi.account;

import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
                .map(AccountPreferencesService::toResponse)
                .orElseGet(() -> AccountPreferencesController.Preferences.empty(true));
    }

    @Transactional
    AccountPreferencesController.Preferences replace(
            long id, String diet, Integer minutes, Integer servings) {
        // Serialize simultaneous saves and account deletion on the existing account row.
        accounts.findByIdForUpdate(id)
                .orElseThrow(() ->
                        new AuthenticationCredentialsNotFoundException("Account no longer exists"));
        if (diet == null && minutes == null && servings == null) {
            preferences.deleteById(id);
            return AccountPreferencesController.Preferences.empty(true);
        }
        AccountPreferences stored =
                preferences.save(new AccountPreferences(id, diet, minutes, servings));
        return toResponse(stored);
    }

    private static AccountPreferencesController.Preferences toResponse(AccountPreferences row) {
        return new AccountPreferencesController.Preferences(
                true, row.diet(), row.preferredCookingMinutes(), row.preferredServings());
    }
}
