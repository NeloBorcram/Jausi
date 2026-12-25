package at.jausi.feature;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
class RepositoryFeaturePreferenceStore implements FeaturePreferenceStore {
    private final FeaturePreferenceRepository repository;

    RepositoryFeaturePreferenceStore(FeaturePreferenceRepository repository) {
        this.repository = Objects.requireNonNull(repository);
    }

    @Override
    public Map<String, Boolean> read(long accountId) {
        if (accountId <= 0) throw unavailable();
        var choices = repository.choices(accountId);
        if (choices == null || choices.size() > 1) throw unavailable();
        Map<String, Boolean> result = new HashMap<>();
        for (var choice : choices) {
            if (choice == null
                    || !FeaturePreferencesService.FEATURE.equals(choice.getFeatureKey())
                    || choice.getEnabled() == null) throw unavailable();
            result.put(choice.getFeatureKey(), choice.getEnabled());
        }
        return Map.copyOf(result);
    }

    @Override
    @Transactional
    public void write(long accountId, String feature, boolean enabled) {
        if (accountId <= 0 || !FeaturePreferencesService.FEATURE.equals(feature)) {
            throw unavailable();
        }
        if (repository.lockParent(accountId).filter(id -> id == accountId).isEmpty()) {
            throw unavailable();
        }
        if (repository.upsert(accountId, feature, enabled) != 1) throw unavailable();
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Feature preference persistence unavailable");
    }
}
