package at.jausi.feature;

import at.jausi.web.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;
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
        return change(key, audience, revision, actor, List.of());
    }

    @Override
    @Transactional
    public Setting change(
            String key,
            ExperienceAudience audience,
            long revision,
            long actor,
            List<Long> targets) {
        if (repository.change(key, audience.name(), revision) != 1) {
            throw ApiException.conflict("Experience flag changed; refresh.");
        }
        // Replacing a selection, and leaving SELECTED, both remove the old membership atomically.
        repository.clearTargets(key);
        for (long target : targets) {
            if (repository.addTarget(key, target) != 1) throw invalidTargets();
        }
        Setting stored = read(key);
        String recordedTargets = auditIds(targets);
        int appended =
                repository.appendChange(
                        key, stored.revision(), audience.name(), actor, recordedTargets);
        if (appended != 1) {
            throw new IllegalStateException("Missing experience change record");
        }
        return audience == ExperienceAudience.SELECTED
                ? stored.withTargets(targetIds(key))
                : stored;
    }

    @Override
    public List<Long> targetIds(String key) {
        return List.copyOf(repository.targetIds(key));
    }

    @Override
    public boolean selected(String key, long actor, long revision) {
        return repository.selected(key, actor, revision);
    }

    @Override
    public boolean betaMember(String key, long actor, long revision) {
        return repository.betaMember(key, actor, revision);
    }

    @Override
    public BetaRoster readBeta() {
        return new BetaRoster(
                repository
                        .betaRevision()
                        .orElseThrow(() -> new IllegalStateException("Missing beta roster")),
                List.copyOf(repository.betaTargetIds()));
    }

    @Override
    @Transactional
    public BetaRoster changeBeta(long revision, List<Long> targets, long actor) {
        if (repository.changeBeta(revision) != 1) {
            throw ApiException.conflict("Beta roster changed; refresh.");
        }
        repository.clearBeta();
        for (long target : targets) {
            if (repository.addBeta(target) != 1) throw invalidTargets();
        }
        var result = readBeta();
        if (repository.appendBetaChange(result.revision(), actor, auditIds(targets)) != 1) {
            throw new IllegalStateException("Missing beta change record");
        }
        return result;
    }

    private static String auditIds(List<Long> targets) {
        return targets.stream().sorted().map(String::valueOf).collect(Collectors.joining(","));
    }

    private static ApiException invalidTargets() {
        return ApiException.validation("targetIds", "INVALID");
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
