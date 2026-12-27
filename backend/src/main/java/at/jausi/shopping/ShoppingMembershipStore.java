package at.jausi.shopping;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** List-scoped persistence. Membership and invite mutations are serialized by the list row. */
@Repository
class ShoppingMembershipStore {
    private final JdbcTemplate jdbc;

    ShoppingMembershipStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    boolean isMember(long listId, long accountId) {
        return Boolean.TRUE.equals(
                jdbc.queryForObject(
                        "select exists(select 1 from shopping_list_member where list_id = ? and account_id = ?)",
                        Boolean.class,
                        listId,
                        accountId));
    }

    long countMemberships(long accountId) {
        return jdbc.queryForObject(
                "select count(*) from shopping_list_member where account_id = ?",
                Long.class,
                accountId);
    }

    List<ShoppingMembershipController.Member> members(long listId) {
        return jdbc.query(
                "select m.id, a.email from shopping_list_member m join account a on a.id = m.account_id where m.list_id = ? order by m.id",
                (rs, i) ->
                        new ShoppingMembershipController.Member(
                                rs.getLong("id"), rs.getString("email")),
                listId);
    }

    Optional<Long> invitedList(String hash) {
        return jdbc
                .query(
                        "select list_id from shopping_list_invitation where token_hash = ?",
                        (rs, i) -> rs.getLong(1),
                        hash)
                .stream()
                .findFirst();
    }

    Optional<Invitation> invitation(long listId) {
        return jdbc
                .query(
                        "select token_hash, expires_at from shopping_list_invitation where list_id = ?",
                        (rs, i) ->
                                new Invitation(
                                        rs.getString("token_hash"),
                                        rs.getObject("expires_at", OffsetDateTime.class)
                                                .toInstant()),
                        listId)
                .stream()
                .findFirst();
    }

    void saveInvite(long listId, String hash, Instant expiresAt) {
        jdbc.update(
                """
                insert into shopping_list_invitation(list_id, token_hash, expires_at)
                values (?, ?, ?)
                on conflict (list_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at
                """,
                listId,
                hash,
                OffsetDateTime.ofInstant(expiresAt, ZoneOffset.UTC));
    }

    void revokeInvite(long listId) {
        jdbc.update("delete from shopping_list_invitation where list_id = ?", listId);
    }

    void addMember(long listId, long accountId) {
        jdbc.update(
                "insert into shopping_list_member(list_id, account_id) values (?, ?)",
                listId,
                accountId);
    }

    boolean removeMember(long listId, long membershipId) {
        return jdbc.update(
                        "delete from shopping_list_member where list_id = ? and id = ?",
                        listId,
                        membershipId)
                == 1;
    }

    boolean leave(long listId, long accountId) {
        return jdbc.update(
                        "delete from shopping_list_member where list_id = ? and account_id = ?",
                        listId,
                        accountId)
                == 1;
    }

    record Invitation(String hash, Instant expiresAt) {}
}
