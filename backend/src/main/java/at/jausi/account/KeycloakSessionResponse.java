package at.jausi.account;

import java.time.Duration;
import java.time.Instant;
import tools.jackson.databind.JsonNode;

/** Require exact matches in the Keycloak Admin REST representations, not coercions. */
// https://www.keycloak.org/docs-api/latest/rest-api/
final class KeycloakSessionResponse {
    private static final Duration MAX_AGE = Duration.ofHours(8);
    private static final Duration IDLE = Duration.ofMinutes(30);

    private KeycloakSessionResponse() {}

    static boolean userEnabled(JsonNode user, String subject) {
        return user != null
                && user.isObject()
                && matches(user.path("id"), subject)
                && user.path("enabled").isBoolean()
                && user.path("enabled").asBoolean();
    }

    static boolean active(
            JsonNode sessions,
            String subject,
            String sid,
            String clientId,
            String clientUuid,
            Instant now) {
        if (sessions == null || !sessions.isArray()) return false;
        JsonNode match = null;
        for (int i = 0; i < sessions.size(); i++) {
            JsonNode candidate = sessions.get(i);
            if (!candidate.isObject() || !candidate.path("id").isString()) return false;
            if (matches(candidate.path("id"), sid)) {
                if (match != null) return false;
                match = candidate;
            }
        }
        try {
            if (match == null
                    || !matches(match.path("userId"), subject)
                    || !match.path("clients").isObject()
                    || !matches(match.path("clients").path(clientUuid), clientId)) {
                return false;
            }
            Instant start = timestamp(match.path("start"));
            Instant lastAccess = timestamp(match.path("lastAccess"));
            return start.isAfter(now.minus(MAX_AGE))
                    && !start.isAfter(now)
                    && lastAccess.isAfter(now.minus(IDLE))
                    && !lastAccess.isAfter(now)
                    && !lastAccess.isBefore(start);
        } catch (RuntimeException invalidTimestamp) {
            return false;
        }
    }

    private static Instant timestamp(JsonNode value) {
        if (!value.isIntegralNumber() || !value.canConvertToLong()) {
            throw new IllegalArgumentException("Invalid time");
        }
        return Instant.ofEpochMilli(value.asLong());
    }

    private static boolean matches(JsonNode value, String expected) {
        return expected != null && value.isString() && expected.equals(value.asString());
    }
}
