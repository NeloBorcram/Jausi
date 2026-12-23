package at.jausi.audit;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;

/** Internal audit storage; no HTTP access or automatic writes until the authorization gate. */
@Service
public class AuditService {
    private static final String COLUMNS =
            "select id, actor_account_id, target_account_id, action, occurred_at, outcome from"
                    + " audit_event ";
    private final JdbcTemplate jdbc;

    public AuditService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Joins the caller's transaction so a failed required append aborts the mutation. */
    public void append(
            long actorId, AuditAction action, Long targetAccountId, AuditOutcome outcome) {
        jdbc.update(
                "insert into audit_event (actor_account_id, action, target_account_id, outcome)"
                        + " values (?, ?, ?, ?)",
                actorId,
                Objects.requireNonNull(action).name(),
                targetAccountId,
                Objects.requireNonNull(outcome).name());
    }

    public List<AuditEvent> recentFor(long actorId) {
        return jdbc.query(
                COLUMNS + "where actor_account_id = ? order by id desc limit 100",
                this::map,
                actorId);
    }

    public List<AuditEvent> recentAll() {
        return jdbc.query(COLUMNS + "order by id desc limit 100", this::map);
    }

    private AuditEvent map(ResultSet row, int rowNum) throws SQLException {
        return new AuditEvent(
                row.getLong("id"),
                row.getLong("actor_account_id"),
                row.getObject("target_account_id", Long.class),
                AuditAction.valueOf(row.getString("action")),
                row.getTimestamp("occurred_at").toInstant(),
                AuditOutcome.valueOf(row.getString("outcome")));
    }
}
