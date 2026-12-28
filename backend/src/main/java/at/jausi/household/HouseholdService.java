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
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A household has its own pantry and membership. It grants no access to private account data. */
@Service
public class HouseholdService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_MEMBERS = 12;

    private final HouseholdRepository repository;
    private final AccountWriteLock accountLock;
    private final ShoppingAccess access;
    private final IngredientCatalog catalog;

    HouseholdService(
            HouseholdRepository repository,
            AccountWriteLock accountLock,
            ShoppingAccess access,
            IngredientCatalog catalog) {
        this.repository = repository;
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

    @Transactional
    State state(long actor) {
        access.requireHouseholdEnabled();
        Long id = repository.membership(actor).orElse(null);
        if (id == null) return new State(null);
        HouseholdRow row = lock(id);
        if (!repository.isMember(row.id(), actor)) throw unavailable();
        return state(row, actor);
    }

    @Transactional
    State create(long actor, String name) {
        access.requireHouseholdEnabled();
        lockAccount(actor);
        if (repository.membership(actor).isPresent())
            throw ApiException.conflict("Already in a household.");
        HouseholdRow row = repository.saveAndFlush(new HouseholdRow(actor, requiredName(name)));
        repository.addMember(row.id(), actor);
        return state(row, actor);
    }

    @Transactional
    State rename(long actor, String name) {
        HouseholdRow row = owner(actor);
        row.rename(requiredName(name));
        return state(row, actor);
    }

    @Transactional
    State disband(long actor) {
        HouseholdRow row = owner(actor);
        repository.delete(row);
        return new State(null);
    }

    @Transactional
    State remove(long actor, long memberId) {
        HouseholdRow row = owner(actor);
        if (memberId == actor) throw ApiException.conflict("Owner cannot remove own membership.");
        if (repository.removeMember(row.id(), memberId) != 1) throw unavailable();
        return state(row, actor);
    }

    @Transactional
    State leave(long actor) {
        HouseholdRow row = member(actor);
        if (row.owner() == actor) throw ApiException.conflict("Owner must dissolve household.");
        repository.removeMember(row.id(), actor);
        return new State(null);
    }

    @Transactional
    Invitation invite(long actor) {
        HouseholdRow row = owner(actor);
        if (repository.countMembers(row.id()) >= MAX_MEMBERS)
            throw ApiException.conflict("Household member limit reached.");
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expires = Instant.now().truncatedTo(ChronoUnit.SECONDS).plus(Duration.ofHours(24));
        repository.saveInvitation(row.id(), hash(code), expires.getEpochSecond());
        return new Invitation(code, expires);
    }

    @Transactional
    void revoke(long actor) {
        HouseholdRow row = owner(actor);
        repository.revokeInvitation(row.id());
    }

    @Transactional(readOnly = true)
    String preview(String code) {
        var preview = repository.preview(hash(code)).orElseThrow(HouseholdService::unavailable);
        access.requireHouseholdOwner(preview.getOwnerId());
        return preview.getName();
    }

    @Transactional
    State accept(long actor, String code) {
        access.requireHouseholdEnabled();
        lockAccount(actor);
        String hash = hash(code);
        long id = repository.invitedHousehold(hash).orElseThrow(HouseholdService::unavailable);
        // Recheck the invitation after locking: replacements and joins serialize on the household.
        HouseholdRow row = lock(id);
        access.requireHouseholdOwner(row.owner());
        if (!repository.isValidInvitation(row.id(), hash)) throw unavailable();
        if (repository.membership(actor).isPresent())
            throw ApiException.conflict("Already in a household.");
        if (repository.countMembers(row.id()) >= MAX_MEMBERS)
            throw ApiException.conflict("Household member limit reached.");
        repository.addMember(row.id(), actor);
        repository.revokeInvitation(row.id());
        return state(row, actor);
    }

    @Transactional
    List<PantryEntry> pantry(long actor, Language language) {
        HouseholdRow row = pantryMember(actor);
        Map<Long, Boolean> entries =
                repository.pantry(row.id()).stream()
                        .collect(
                                Collectors.toMap(
                                        HouseholdRepository.PantryProjection::getIngredientId,
                                        HouseholdRepository.PantryProjection::getUsedUp));
        if (entries.isEmpty()) return List.of();
        return catalog.findAll(List.copyOf(entries.keySet())).stream()
                .sorted(Comparator.comparing(i -> i.getName(language), language.collator()))
                .map(i -> entry(i, language, entries.get(i.getId())))
                .toList();
    }

    @Transactional
    PantryEntry save(long actor, long ingredientId, boolean usedUp, Language language) {
        HouseholdRow row = pantryMember(actor);
        Ingredient ingredient =
                catalog.findAll(List.of(ingredientId)).stream()
                        .findFirst()
                        .orElseThrow(() -> ApiException.notFound("Ingredient not in catalog."));
        repository.upsertPantry(row.id(), ingredientId, usedUp);
        return entry(ingredient, language, usedUp);
    }

    @Transactional
    void delete(long actor, long ingredientId) {
        HouseholdRow row = pantryMember(actor);
        repository.deletePantry(row.id(), ingredientId);
    }

    /** Called only by the explicit received-shopping transaction, with validated catalog IDs. */
    @Transactional
    public void restore(long actor, List<Long> ingredientIds) {
        HouseholdRow row = pantryMember(actor);
        for (long ingredientId : ingredientIds)
            repository.upsertPantry(row.id(), ingredientId, false);
    }

    private static PantryEntry entry(Ingredient ingredient, Language language, boolean usedUp) {
        return new PantryEntry(
                ingredient.getId(), ingredient.getName(language), usedUp ? true : null);
    }

    private HouseholdRow pantryMember(long actor) {
        HouseholdRow row = member(actor);
        if (repository.countMembers(row.id()) < 2) throw unavailable();
        return row;
    }

    private HouseholdRow owner(long actor) {
        HouseholdRow row = member(actor);
        if (row.owner() != actor) throw unavailable();
        return row;
    }

    private HouseholdRow member(long actor) {
        access.requireHouseholdEnabled();
        long id = repository.membership(actor).orElseThrow(HouseholdService::unavailable);
        HouseholdRow row = lock(id);
        // Membership may have been withdrawn while the lock was being acquired.
        if (!repository.isMember(row.id(), actor)) throw unavailable();
        access.requireHouseholdOwner(row.owner());
        return row;
    }

    private HouseholdRow lock(long id) {
        return repository.findForUpdateById(id).orElseThrow(HouseholdService::unavailable);
    }

    private State state(HouseholdRow row, long actor) {
        access.requireHouseholdOwner(row.owner());
        List<Member> members =
                repository.members(row.id()).stream()
                        .map(m -> new Member(m.getId(), m.getEmail(), role(row, m.getId())))
                        .toList();
        Role role = role(row, actor);
        Instant expiry =
                role == Role.OWNER
                        ? repository
                                .invitationExpirySecond(row.id())
                                .map(Instant::ofEpochSecond)
                                .orElse(null)
                        : null;
        return new State(
                new Household(row.id(), row.name(), role, members, expiry, members.size() >= 2));
    }

    private static Role role(HouseholdRow row, long actor) {
        return row.owner() == actor ? Role.OWNER : Role.MEMBER;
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
