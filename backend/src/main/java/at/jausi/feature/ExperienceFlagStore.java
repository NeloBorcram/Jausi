package at.jausi.feature;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;

interface ExperienceFlagStore {
    record Setting(
            String key,
            ExperienceAudience audience,
            long revision,
            Instant enabledAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<Long> targetIds) {
        Setting(String key, ExperienceAudience audience, long revision, Instant enabledAt) {
            this(key, audience, revision, enabledAt, null);
        }

        Setting withTargets(List<Long> targets) {
            return new Setting(key, audience, revision, enabledAt, List.copyOf(targets));
        }
    }

    record BetaRoster(
            long revision,
            List<Long> targetIds,
            @JsonInclude(JsonInclude.Include.NON_NULL) NotificationSummary notification) {
        BetaRoster(long revision, List<Long> targetIds) {
            this(revision, targetIds, null);
        }

        BetaRoster withNotification(NotificationSummary summary) {
            return new BetaRoster(revision, targetIds, summary);
        }
    }

    record NotificationSummary(long sent, long failed, long skipped) {}

    Setting read(String key);

    Setting change(String key, ExperienceAudience audience, long revision, long actor);

    Setting change(
            String key,
            ExperienceAudience audience,
            long revision,
            long actor,
            List<Long> targetIds);

    Instant createdAt(long actor);

    List<Long> targetIds(String key);

    boolean selected(String key, long actor, long revision);

    boolean betaMember(String key, long actor, long revision);

    BetaRoster readBeta();

    BetaRoster changeBeta(long revision, List<Long> targetIds, long actor);
}
