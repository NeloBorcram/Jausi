package at.jausi.account;

import static at.jausi.support.TestAccount.credentials;
import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A session that survives the deletion of its account (ending it failed, or a concurrent login
 * stored it after the cleanup) must never act on a new account that registers with the same e-mail
 * address.
 */
@ApiTest
class StaleSessionTest {
    private static final long RICE = 108;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @Test
    void survivingSessionOfDeletedAccountIsUnauthenticatedAfterReRegistration() {
        TestAccount old = TestAccount.register(port);
        ApiClient stale = old.client();
        ApiClient deleter = old.loginOnNewDevice(port);
        List<Map<String, Object>> sessions =
                jdbc.queryForList(
                        "select * from spring_session where principal_name = ?", old.email());
        List<Map<String, Object>> attributes =
                jdbc.queryForList(
                        "select a.* from spring_session_attributes a join spring_session s on s.primary_id = a.session_primary_id"
                                + " where s.principal_name = ?",
                        old.email());
        assertThat(sessions).hasSize(2);

        assertThat(deleter.delete("/api/account", Map.of("password", old.password())).status())
                .isEqualTo(204);
        restore(sessions, attributes);

        ApiClient fresh = new ApiClient(port);
        ApiResponse registration =
                fresh.post("/api/account", credentials(old.email(), "another-secret-2"));
        assertThat(registration.status()).as(registration.toString()).isEqualTo(201);
        assertThat(fresh.put("/api/pantry/" + RICE, null).status()).isEqualTo(200);

        ApiResponse session = stale.get("/api/session");
        assertThat(session.status()).as("stale session on /api/session: " + session).isEqualTo(401);
        ApiResponse pantry = stale.get("/api/pantry");
        assertThat(pantry.status()).as("stale session on /api/pantry: " + pantry).isEqualTo(401);
        ApiResponse delete = stale.delete("/api/pantry/" + RICE);
        assertThat(delete.status())
                .as("stale session must not change data: " + delete)
                .isEqualTo(401);
        assertThat(fresh.get("/api/pantry").json()).hasSize(1);
    }

    private void restore(List<Map<String, Object>> sessions, List<Map<String, Object>> attributes) {
        for (Map<String, Object> s : sessions) {
            jdbc.update(
                    "insert into spring_session (primary_id, session_id, creation_time, last_access_time,"
                            + " max_inactive_interval, expiry_time, principal_name) values (?, ?, ?, ?, ?, ?, ?)",
                    s.get("primary_id"),
                    s.get("session_id"),
                    s.get("creation_time"),
                    s.get("last_access_time"),
                    s.get("max_inactive_interval"),
                    s.get("expiry_time"),
                    s.get("principal_name"));
        }
        for (Map<String, Object> a : attributes) {
            jdbc.update(
                    "insert into spring_session_attributes (session_primary_id, attribute_name, attribute_bytes)"
                            + " values (?, ?, ?)",
                    a.get("session_primary_id"),
                    a.get("attribute_name"),
                    a.get("attribute_bytes"));
        }
    }
}
