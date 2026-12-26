package at.jausi.feature;

import java.time.Instant;

enum ExperienceAudience {
    NONE,
    NEW,
    ALL,
    BETA,
    SELECTED;

    boolean includes(Instant accountCreatedAt, Instant enabledAt) {
        return switch (this) {
            case NONE, BETA, SELECTED -> false;
            case ALL -> true;
            case NEW ->
                    accountCreatedAt != null
                            && enabledAt != null
                            && !accountCreatedAt.isBefore(enabledAt);
        };
    }
}
