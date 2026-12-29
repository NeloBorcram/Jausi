package at.jausi.shopping;

import at.jausi.web.ApiException;
import org.springframework.stereotype.Component;

/** Access is list-local; a member has no app roles or access to the owner's other data. */
@Component
class ShoppingListAuthority {
    enum Role {
        OWNER,
        EDITOR
    }

    private final ShoppingListRepository lists;
    private final ShoppingMembershipStore members;

    ShoppingListAuthority(ShoppingListRepository lists, ShoppingMembershipStore members) {
        this.lists = lists;
        this.members = members;
    }

    Accessible readable(long actor, long listId) {
        return check(actor, lists.findById(listId).orElseThrow(ShoppingListAuthority::notFound));
    }

    /** Caller holds a transaction; list lock serializes edits with membership revocation. */
    Accessible writable(long actor, long listId) {
        Accessible access =
                check(
                        actor,
                        lists.findForUpdateById(listId)
                                .orElseThrow(ShoppingListAuthority::notFound));
        if (access.list().archived()) throw ApiException.conflict("Shopping list archived.");
        return access;
    }

    private Accessible check(long actor, ShoppingListRow list) {
        if (list.accountId() == actor) return new Accessible(list, Role.OWNER);
        if (members.isMember(list.id(), actor)) return new Accessible(list, Role.EDITOR);
        throw notFound();
    }

    private static ApiException notFound() {
        return ApiException.notFound("Shopping list not found.");
    }

    record Accessible(ShoppingListRow list, Role role) {}
}
