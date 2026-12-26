package at.jausi.feature;

import java.time.Instant;

interface ExperienceFlagStore {
    record Setting(String key, ExperienceAudience audience, long revision, Instant enabledAt) {}

    Setting read(String key);

    Setting change(String key, ExperienceAudience audience, long revision, long actor);

    Instant createdAt(long actor);
}
