package at.jausi.shopping;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** List-scoped persistence. Membership and invite mutations are serialized by the list row. */
@Component
class ShoppingMembershipStore {
    private final ShoppingMembershipRepository repository;

    ShoppingMembershipStore(ShoppingMembershipRepository repository) {
        this.repository = repository;
    }

    boolean isMember(long listId, long accountId) {
        return repository.isMember(listId, accountId);
    }

    long countMemberships(long accountId) {
        return repository.countMemberships(accountId);
    }

    List<ShoppingMembershipController.Member> members(long listId) {
        return repository.members(listId).stream()
                .map(row -> new ShoppingMembershipController.Member(row.getId(), row.getEmail()))
                .toList();
    }

    Optional<Long> invitedList(String hash) {
        return repository.invitedList(hash);
    }

    Optional<Invitation> invitation(long listId) {
        return repository
                .invitation(listId)
                .map(row ->
                        new Invitation(
                                row.getHash(),
                                Instant.ofEpochSecond(row.getExpirySecond()),
                                row.getInviterName()));
    }

    void saveInvite(long listId, String hash, Instant expiresAt, String inviterName) {
        repository.saveInvite(listId, hash, expiresAt.getEpochSecond(), inviterName);
    }

    void revokeInvite(long listId) {
        repository.revokeInvite(listId);
    }

    void addMember(long listId, long accountId) {
        repository.addMember(listId, accountId);
    }

    boolean removeMember(long listId, long membershipId) {
        return repository.removeMember(listId, membershipId) == 1;
    }

    boolean leave(long listId, long accountId) {
        return repository.leave(listId, accountId) == 1;
    }

    record Invitation(String hash, Instant expiresAt, String inviterName) {}
}
