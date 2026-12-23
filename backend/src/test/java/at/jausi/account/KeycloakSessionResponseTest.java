package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class KeycloakSessionResponseTest {
    private static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    private static final String CLIENT_UUID = "test-client-uuid";
    private static final String SUBJECT = "test-subject";
    private static final String SID = "test-session";
    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void requiresExactEnabledUser() {
        assertThat(
                        KeycloakSessionResponse.userEnabled(
                                json.readTree("{\"id\":\"test-subject\",\"enabled\":true}"),
                                SUBJECT))
                .isTrue();
        for (String invalid :
                new String[] {
                    "{}",
                    "{\"id\":\"other\",\"enabled\":true}",
                    "{\"id\":\"test-subject\",\"enabled\":false}",
                    "{\"id\":\"test-subject\",\"enabled\":\"true\"}"
                }) {
            assertThat(KeycloakSessionResponse.userEnabled(json.readTree(invalid), SUBJECT))
                    .isFalse();
        }
    }

    private String session(long start, long access) {
        return """
        {"id":"test-session","userId":"test-subject","clients":{"test-client-uuid":"jausi"},"start":%d,"lastAccess":%d}
        """
                .formatted(start, access)
                .trim();
    }

    private boolean active(String response) {
        return KeycloakSessionResponse.active(
                json.readTree(response), SUBJECT, SID, "jausi", CLIENT_UUID, NOW);
    }

    @Test
    void requiresOneMatchingActiveSessionAndExactClientUuid() {
        var valid =
                session(NOW.minusSeconds(600).toEpochMilli(), NOW.minusSeconds(1).toEpochMilli());
        assertThat(active("[" + valid + "]")).isTrue();
        assertThat(active("[]")).isFalse();
        assertThat(active("[" + valid + "," + valid + "]")).isFalse();
        assertThat(active("[" + valid.replace(CLIENT_UUID, "other-uuid") + "]")).isFalse();
        assertThat(active("[" + valid.replace(SUBJECT, "other-subject") + "]")).isFalse();
        assertThat(active("[" + valid.replace(SID, "other-session") + "]")).isFalse();
        assertThat(active("[" + valid.replace("\"jausi\"", "\"wrong-client\"") + "]")).isFalse();
    }

    @Test
    void rejectsExpiredFutureAndInvalidSessionTimestamps() {
        var current = NOW.minusSeconds(1).toEpochMilli();
        for (String invalid :
                new String[] {
                    session(NOW.minusSeconds(8 * 3600).toEpochMilli(), current),
                    session(
                            NOW.minusSeconds(3600).toEpochMilli(),
                            NOW.minusSeconds(1800).toEpochMilli()),
                    session(NOW.plusSeconds(1).toEpochMilli(), current),
                    session(NOW.minusSeconds(5).toEpochMilli(), NOW.plusSeconds(1).toEpochMilli()),
                    session(NOW.minusSeconds(1).toEpochMilli(), NOW.minusSeconds(2).toEpochMilli())
                }) {
            assertThat(active("[" + invalid + "]")).isFalse();
        }
        assertThat(active("[{\"id\":\"test-session\"}]")).isFalse();
    }
}
