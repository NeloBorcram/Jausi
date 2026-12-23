package at.jausi.account;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Objects;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Internal storage for verified, session-scoped logout tokens. The caller must validate the signed
 * token before recording and acknowledge successful delivery only after the transaction commits.
 * This store does not check token freshness or authenticate callers.
 */
final class BackChannelRevocationStore {
    enum Outcome {
        RECORDED,
        REPLAY,
        CONFLICT
    }

    private final JdbcTemplate jdbc;

    BackChannelRevocationStore(JdbcTemplate jdbc) {
        this.jdbc = Objects.requireNonNull(jdbc);
    }

    Outcome record(
            String issuer,
            String clientId,
            String sid,
            String subject,
            String jti,
            Instant expiresAt) {
        validateBinding(issuer, clientId, sid, subject);
        requireIdentifier(jti, 255);
        if (expiresAt == null) throw invalidBinding();
        try {
            // The unique key serializes competing deliveries. Never overwrite the original binding.
            int inserted =
                    jdbc.update(
                            """
                            insert into backchannel_revocation
                                (issuer, client_id, session_id, subject, token_id, expiry_second, expiry_nano)
                            values (?, ?, ?, ?, ?, ?, ?)
                            on conflict (issuer, client_id, token_id) do nothing
                            """,
                            issuer,
                            clientId,
                            sid,
                            subject,
                            jti,
                            expiresAt.getEpochSecond(),
                            expiresAt.getNano());
            if (inserted == 1) return Outcome.RECORDED;
            if (inserted != 0) throw unavailable();

            // In READ COMMITTED this statement sees the committed competing delivery. A failed
            // read or serialization error must not be acknowledged by the eventual endpoint.
            boolean identical =
                    exists(
                            """
                            select exists (select 1 from backchannel_revocation
                                where issuer = ? and client_id = ? and token_id = ?
                                and session_id = ? and subject is not distinct from ?
                                and expiry_second = ? and expiry_nano = ?)
                            """,
                            issuer,
                            clientId,
                            jti,
                            sid,
                            subject,
                            expiresAt.getEpochSecond(),
                            expiresAt.getNano());
            return identical ? Outcome.REPLAY : Outcome.CONFLICT;
        } catch (DataAccessException failure) {
            throw unavailable();
        }
    }

    boolean isRevoked(String issuer, String clientId, String sid, String subject) {
        validateBinding(issuer, clientId, sid, subject);
        requireIdentifier(subject, 255);
        try {
            // A missing token subject binds only the exact issuer/client/session, never all user
            // sessions. Token expiration bounds delivery validation, not revocation lifetime.
            return exists(
                    """
                    select exists (select 1 from backchannel_revocation
                        where issuer = ? and client_id = ? and session_id = ?
                        and (subject is null or subject = ?))
                    """,
                    issuer,
                    clientId,
                    sid,
                    subject);
        } catch (DataAccessException failure) {
            throw unavailable();
        }
    }

    private boolean exists(String sql, Object... args) {
        Boolean result = jdbc.queryForObject(sql, Boolean.class, args);
        if (result == null) throw unavailable();
        return result;
    }

    private static void validateBinding(
            String issuer, String clientId, String sid, String subject) {
        requireIdentifier(issuer, 512);
        try {
            URI uri = URI.create(issuer);
            if (!"https".equals(uri.getScheme())
                    || uri.getHost() == null
                    || uri.getRawUserInfo() != null
                    || uri.getRawQuery() != null
                    || uri.getRawFragment() != null) {
                throw invalidBinding();
            }
        } catch (IllegalArgumentException invalid) {
            throw invalidBinding();
        }
        requireIdentifier(clientId, 255);
        requireIdentifier(sid, 255);
        if (subject != null) requireIdentifier(subject, 255);
    }

    private static void requireIdentifier(String value, int maxBytes) {
        if (value == null
                || value.isBlank()
                || value.length() > maxBytes
                || value.chars().anyMatch(Character::isISOControl)
                || !StandardCharsets.UTF_8.newEncoder().canEncode(value)
                || value.getBytes(StandardCharsets.UTF_8).length > maxBytes) {
            throw invalidBinding();
        }
    }

    private static IllegalArgumentException invalidBinding() {
        return new IllegalArgumentException("Invalid revocation binding");
    }

    private static IllegalStateException unavailable() {
        return new IllegalStateException("Revocation storage unavailable");
    }
}
