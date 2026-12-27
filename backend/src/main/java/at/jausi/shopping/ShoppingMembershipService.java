package at.jausi.shopping;

import at.jausi.account.AccountWriteLock;
import at.jausi.web.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Explicit authenticated editor invitations, with no email lookup or guest authority. */
@Service
class ShoppingMembershipService {
    private static final int MAX_MEMBERS = 10;
    private static final int MAX_JOINED_LISTS = 20;
    private static final Duration LIFETIME = Duration.ofHours(24);
    private static final Pattern CODE = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final AccountWriteLock accountLock;
    private final ShoppingListRepository lists;
    private final ShoppingMembershipStore store;

    ShoppingMembershipService(
            AccountWriteLock accountLock,
            ShoppingListRepository lists,
            ShoppingMembershipStore store) {
        this.accountLock = accountLock;
        this.lists = lists;
        this.store = store;
    }

    @Transactional
    ShoppingMembershipController.MemberState roster(long actor, long listId) {
        ownerLocked(actor, listId);
        return state(listId);
    }

    @Transactional
    ShoppingMembershipController.Invitation issue(long actor, long listId) {
        if (ownerLocked(actor, listId).archived()) {
            throw ApiException.conflict("Shopping list archived.");
        }
        if (store.members(listId).size() >= MAX_MEMBERS) throw limit();
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expires = Instant.now().truncatedTo(ChronoUnit.SECONDS).plus(LIFETIME);
        store.saveInvite(listId, hash(code), expires);
        return new ShoppingMembershipController.Invitation(code, expires);
    }

    @Transactional
    ShoppingMembershipController.MemberState cancel(long actor, long listId) {
        ownerLocked(actor, listId);
        store.revokeInvite(listId);
        return state(listId);
    }

    @Transactional
    ShoppingMembershipController.MemberState revoke(long actor, long listId, long membershipId) {
        ownerLocked(actor, listId);
        if (!store.removeMember(listId, membershipId)) throw notFound();
        return state(listId);
    }

    @Transactional
    void leave(long actor, long listId) {
        // Lock parent before membership mutation, same ordering as owner revocation.
        lists.findForUpdateById(listId).orElseThrow(ShoppingMembershipService::notFound);
        if (!store.leave(listId, actor)) throw notFound();
    }

    @Transactional
    ShoppingMembershipController.Accepted accept(long actor, String code) {
        if (code == null || !CODE.matcher(code).matches()) {
            throw ApiException.validation("code", "INVALID");
        }
        // Per-account quota and account deletion serialize before acquiring any list lock.
        if (!accountLock.acquire(actor)) throw notFound();
        String hash = hash(code);
        long listId = store.invitedList(hash).orElseThrow(ShoppingMembershipService::notFound);
        ShoppingListRow list =
                lists.findForUpdateById(listId).orElseThrow(ShoppingMembershipService::notFound);
        if (list.archived()) throw notFound();
        // Re-read after the lock: issue/revoke/other acceptance may have won the race.
        store.invitation(listId)
                .filter(row -> row.hash().equals(hash) && row.expiresAt().isAfter(Instant.now()))
                .orElseThrow(ShoppingMembershipService::notFound);
        if (list.accountId() == actor || store.isMember(listId, actor)) {
            throw ApiException.conflict("Account already has access to this shopping list.");
        }
        if (store.members(listId).size() >= MAX_MEMBERS
                || store.countMemberships(actor) >= MAX_JOINED_LISTS) throw limit();
        store.addMember(listId, actor);
        store.revokeInvite(listId);
        return new ShoppingMembershipController.Accepted(listId);
    }

    private ShoppingMembershipController.MemberState state(long listId) {
        Instant expiry =
                store.invitation(listId)
                        .map(ShoppingMembershipStore.Invitation::expiresAt)
                        .filter(value -> value.isAfter(Instant.now()))
                        .orElse(null);
        List<ShoppingMembershipController.Member> members = store.members(listId);
        return new ShoppingMembershipController.MemberState(members, expiry);
    }

    private ShoppingListRow ownerLocked(long actor, long listId) {
        return lists.findForUpdateByIdAndAccountId(listId, actor)
                .orElseThrow(ShoppingMembershipService::notFound);
    }

    private static String hash(String code) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(code.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 unavailable", impossible);
        }
    }

    private static ApiException notFound() {
        return ApiException.notFound("Shopping list, invitation or membership not found.");
    }

    private static ApiException limit() {
        return ApiException.conflict("Shopping membership limit reached.");
    }
}
