package at.jausi.feature;

import java.time.Instant;

enum ExperienceAudience {
    NONE,
    NEW,
    ALL;

    boolean includes(Instant accountCreatedAt, Instant enabledAt) {
        return switch (this) {
            case NONE -> false;
            case ALL -> true;
            case NEW ->
                    accountCreatedAt != null
                            && enabledAt != null
                            && !accountCreatedAt.isBefore(enabledAt);
        };
    }
}
