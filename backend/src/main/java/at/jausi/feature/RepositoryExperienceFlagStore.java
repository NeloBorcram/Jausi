package at.jausi.feature;

import at.jausi.web.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
class RepositoryExperienceFlagStore implements ExperienceFlagStore {
    private final ExperienceFlagRepository repository;

    RepositoryExperienceFlagStore(ExperienceFlagRepository repository) {
        this.repository = repository;
    }

    @Override
    public Setting read(String key) {
        return repository
                .findById(key)
                .map(ExperienceFlagRow::setting)
                .orElseThrow(() -> new IllegalStateException("Missing experience flag"));
    }

    @Override
    @Transactional
    public Setting change(String key, ExperienceAudience audience, long revision, long actor) {
        // The atomic update checks the expected revision. Re-selecting the same audience preserves
        // its original activation cutoff.
        if (repository.change(key, audience.name(), revision) != 1) {
            throw ApiException.conflict("Experience flag changed; refresh.");
        }
        Setting stored = read(key);
        if (repository.appendChange(key, stored.revision(), audience.name(), actor) != 1) {
            throw new IllegalStateException("Missing experience change record");
        }
        return stored;
    }

    @Override
    public Instant createdAt(long actor) {
        return repository
                .creationEpoch(actor)
                .map(RepositoryExperienceFlagStore::instant)
                .orElse(null);
    }

    private static Instant instant(BigDecimal epoch) {
        BigDecimal[] parts = epoch.divideAndRemainder(BigDecimal.ONE);
        return Instant.ofEpochSecond(
                parts[0].longValueExact(), parts[1].movePointRight(9).longValueExact());
    }
}
