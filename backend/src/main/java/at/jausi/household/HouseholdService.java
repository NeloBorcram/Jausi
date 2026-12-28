package at.jausi.household;

import at.jausi.account.AccountWriteLock;
import at.jausi.catalog.Ingredient;
import at.jausi.catalog.IngredientCatalog;
import at.jausi.feature.ShoppingAccess;
import at.jausi.web.ApiException;
import at.jausi.web.Input;
import at.jausi.web.Language;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A household has its own pantry and membership. It grants no access to private account data. */
@Service
public class HouseholdService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_MEMBERS = 12;

    private final JdbcTemplate jdbc;
    private final AccountWriteLock accountLock;
    private final ShoppingAccess access;
    private final IngredientCatalog catalog;

    HouseholdService(
            JdbcTemplate jdbc,
            AccountWriteLock accountLock,
            ShoppingAccess access,
            IngredientCatalog catalog) {
        this.jdbc = jdbc;
        this.accountLock = accountLock;
        this.access = access;
        this.catalog = catalog;
    }

    enum Role {
        OWNER,
        MEMBER
    }

    record Member(long id, String email, Role role) {}

    record Household(
            long id,
            String name,
            Role role,
            List<Member> members,
            Instant invitationExpiresAt,
            boolean sharedPantryAvailable) {}

    record State(Household household) {}

    record Invitation(String code, Instant expiresAt) {
        @Override
        public String toString() {
            return "Household invitation (secret redacted)";
        }
    }

    record PantryEntry(
            long ingredientId,
            String name,
            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean usedUp) {}

    private record Row(long id, long owner, String name) {}

    @Transactional
    State state(long actor) {
        access.requireHouseholdEnabled();
        Long id = membership(actor);
        if (id == null) return new State(null);
        Row row = find(id, true);
        if (!isMember(row.id(), actor)) throw unavailable();
        return state(row, actor);
    }

    @Transactional
    State create(long actor, String name) {
        access.requireHouseholdEnabled();
        lockAccount(actor);
        if (membership(actor) != null) throw ApiException.conflict("Already in a household.");
        Long id =
                jdbc.queryForObject(
                        "insert into household (owner_account_id, name) values (?, ?) returning id",
                        Long.class,
                        actor,
                        requiredName(name));
        jdbc.update(
                "insert into household_member (household_id, account_id) values (?, ?)", id, actor);
        return state(find(id, true), actor);
    }

    @Transactional
    State rename(long actor, String name) {
        Row row = owner(actor);
        jdbc.update("update household set name = ? where id = ?", requiredName(name), row.id());
        return state(find(row.id(), true), actor);
    }

    @Transactional
    State disband(long actor) {
        Row row = owner(actor);
        jdbc.update("delete from household where id = ?", row.id());
        return new State(null);
    }

    @Transactional
    State remove(long actor, long memberId) {
        Row row = owner(actor);
        if (memberId == actor) throw ApiException.conflict("Owner cannot remove own membership.");
        if (jdbc.update(
                        "delete from household_member where household_id = ? and account_id = ?",
                        row.id(),
                        memberId)
                != 1) throw unavailable();
        return state(row, actor);
    }

    @Transactional
    State leave(long actor) {
        Row row = member(actor);
        if (row.owner() == actor) throw ApiException.conflict("Owner must dissolve household.");
        jdbc.update(
                "delete from household_member where household_id = ? and account_id = ?",
                row.id(),
                actor);
        return new State(null);
    }

    @Transactional
    Invitation invite(long actor) {
        Row row = owner(actor);
        if (count(row.id()) >= MAX_MEMBERS)
            throw ApiException.conflict("Household member limit reached.");
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expires = Instant.now().plus(Duration.ofHours(24));
        jdbc.update(
                """
                insert into household_invitation (household_id, token_hash, expires_at) values (?, ?, ?)
                on conflict (household_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at
                """,
                row.id(),
                hash(code),
                Timestamp.from(expires));
        return new Invitation(code, expires);
    }

    @Transactional
    void revoke(long actor) {
        Row row = owner(actor);
        jdbc.update("delete from household_invitation where household_id = ?", row.id());
    }

    @Transactional(readOnly = true)
    String preview(String code) {
        String tokenHash = hash(code);
        Row row =
                jdbc
                        .query(
                                """
                                select h.id, h.owner_account_id, h.name
                                from household h join household_invitation i on h.id = i.household_id
                                where i.token_hash = ? and i.expires_at > now()
                                """,
                                (rs, n) ->
                                        new Row(
                                                rs.getLong("id"),
                                                rs.getLong("owner_account_id"),
                                                rs.getString("name")),
                                tokenHash)
                        .stream()
                        .findFirst()
                        .orElseThrow(HouseholdService::unavailable);
        access.requireHouseholdOwner(row.owner());
        return row.name();
    }

    @Transactional
    State accept(long actor, String code) {
        access.requireHouseholdEnabled();
        lockAccount(actor);
        String hash = hash(code);
        List<Long> ids =
                jdbc.queryForList(
                        "select household_id from household_invitation where token_hash = ? and"
                                + " expires_at > now()",
                        Long.class,
                        hash);
        if (ids.isEmpty()) throw unavailable();
        // Recheck the invitation after locking: replacements and joins serialize on the household.
        Row row = find(ids.getFirst(), true);
        access.requireHouseholdOwner(row.owner());
        if (!Boolean.TRUE.equals(
                jdbc.queryForObject(
                        "select exists(select 1 from household_invitation where household_id = ?"
                                + " and token_hash = ? and expires_at > now())",
                        Boolean.class,
                        row.id(),
                        hash))) throw unavailable();
        if (membership(actor) != null) throw ApiException.conflict("Already in a household.");
        if (count(row.id()) >= MAX_MEMBERS)
            throw ApiException.conflict("Household member limit reached.");
        jdbc.update(
                "insert into household_member (household_id, account_id) values (?, ?)",
                row.id(),
                actor);
        jdbc.update("delete from household_invitation where household_id = ?", row.id());
        return state(row, actor);
    }

    @Transactional
    List<PantryEntry> pantry(long actor, Language language) {
        Row row = pantryMember(actor);
        Map<Long, Boolean> entries =
                jdbc
                        .query(
                                "select ingredient_id, used_up from household_pantry_item where"
                                        + " household_id = ?",
                                (rs, n) ->
                                        Map.entry(
                                                rs.getLong("ingredient_id"),
                                                rs.getBoolean("used_up")),
                                row.id())
                        .stream()
                        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        if (entries.isEmpty()) return List.of();
        return catalog.findAll(List.copyOf(entries.keySet())).stream()
                .sorted(Comparator.comparing(i -> i.getName(language), language.collator()))
                .map(i -> entry(i, language, entries.get(i.getId())))
                .toList();
    }

    @Transactional
    PantryEntry save(long actor, long ingredientId, boolean usedUp, Language language) {
        Row row = pantryMember(actor);
        Ingredient ingredient =
                catalog.findAll(List.of(ingredientId)).stream()
                        .findFirst()
                        .orElseThrow(() -> ApiException.notFound("Ingredient not in catalog."));
        upsert(row.id(), ingredientId, usedUp);
        return entry(ingredient, language, usedUp);
    }

    @Transactional
    void delete(long actor, long ingredientId) {
        Row row = pantryMember(actor);
        jdbc.update(
                "delete from household_pantry_item where household_id = ? and ingredient_id = ?",
                row.id(),
                ingredientId);
    }

    /** Called only by the explicit received-shopping transaction, with validated catalog IDs. */
    @Transactional
    public void restore(long actor, List<Long> ingredientIds) {
        Row row = pantryMember(actor);
        for (long ingredientId : ingredientIds) upsert(row.id(), ingredientId, false);
    }

    private void upsert(long id, long ingredientId, boolean usedUp) {
        jdbc.update(
                """
                insert into household_pantry_item (household_id, ingredient_id, used_up) values (?, ?, ?)
                on conflict (household_id, ingredient_id) do update set used_up = excluded.used_up
                """,
                id,
                ingredientId,
                usedUp);
    }

    private static PantryEntry entry(Ingredient ingredient, Language language, boolean usedUp) {
        return new PantryEntry(
                ingredient.getId(), ingredient.getName(language), usedUp ? true : null);
    }

    private Row pantryMember(long actor) {
        Row row = member(actor);
        if (count(row.id()) < 2) throw unavailable();
        return row;
    }

    private Row owner(long actor) {
        Row row = member(actor);
        if (row.owner() != actor) throw unavailable();
        return row;
    }

    private Row member(long actor) {
        access.requireHouseholdEnabled();
        Long id = membership(actor);
        if (id == null) throw unavailable();
        Row row = find(id, true);
        // Membership may have been withdrawn while the lock was being acquired.
        if (!isMember(row.id(), actor)) throw unavailable();
        access.requireHouseholdOwner(row.owner());
        return row;
    }

    private Row find(long id, boolean locked) {
        return jdbc
                .query(
                        "select id, owner_account_id, name from household where id = ?"
                                + (locked ? " for update" : ""),
                        (rs, n) ->
                                new Row(
                                        rs.getLong("id"),
                                        rs.getLong("owner_account_id"),
                                        rs.getString("name")),
                        id)
                .stream()
                .findFirst()
                .orElseThrow(HouseholdService::unavailable);
    }

    private State state(Row row, long actor) {
        access.requireHouseholdOwner(row.owner());
        List<Member> members =
                jdbc.query(
                        """
                        select a.id, a.email from household_member m
                        join account a on a.id = m.account_id
                        where m.household_id = ? order by a.id
                        """,
                        (rs, n) ->
                                new Member(
                                        rs.getLong("id"),
                                        rs.getString("email"),
                                        role(row, rs.getLong("id"))),
                        row.id());
        Role role = role(row, actor);
        Instant expiry =
                role == Role.OWNER
                        ? jdbc
                                .query(
                                        "select expires_at from household_invitation where"
                                                + " household_id = ? and expires_at > now()",
                                        (rs, n) -> rs.getTimestamp("expires_at").toInstant(),
                                        row.id())
                                .stream()
                                .findFirst()
                                .orElse(null)
                        : null;
        return new State(
                new Household(row.id(), row.name(), role, members, expiry, members.size() >= 2));
    }

    private static Role role(Row row, long actor) {
        return row.owner() == actor ? Role.OWNER : Role.MEMBER;
    }

    private Long membership(long actor) {
        return jdbc
                .queryForList(
                        "select household_id from household_member where account_id = ?",
                        Long.class,
                        actor)
                .stream()
                .findFirst()
                .orElse(null);
    }

    private boolean isMember(long id, long actor) {
        return Boolean.TRUE.equals(
                jdbc.queryForObject(
                        "select exists(select 1 from household_member where household_id = ? and"
                                + " account_id = ?)",
                        Boolean.class,
                        id,
                        actor));
    }

    private int count(long id) {
        return jdbc.queryForObject(
                "select count(*) from household_member where household_id = ?", Integer.class, id);
    }

    private void lockAccount(long actor) {
        if (!accountLock.acquire(actor)) throw unavailable();
    }

    private static String requiredName(String value) {
        if (value == null
                || value.isBlank()
                || value.strip().length() > 100
                || Input.hasControlOrLineBreak(value))
            throw ApiException.validation("name", "INVALID");
        return value.strip();
    }

    private static String hash(String secret) {
        if (secret == null || !secret.matches("[A-Za-z0-9_-]{43}")) throw unavailable();
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(secret.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 unavailable", impossible);
        }
    }

    private static ApiException unavailable() {
        return ApiException.notFound("Household unavailable.");
    }
}
