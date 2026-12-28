package at.jausi.shopping;

import at.jausi.account.CurrentAccount;
import at.jausi.feature.ShoppingAccess;
import at.jausi.web.ApiException;
import java.time.Instant;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class ShoppingMembershipController {
    private final CurrentAccount account;
    private final ShoppingAccess access;
    private final ShoppingMembershipService membership;

    ShoppingMembershipController(
            CurrentAccount account, ShoppingAccess access, ShoppingMembershipService membership) {
        this.account = account;
        this.access = access;
        this.membership = membership;
    }

    @GetMapping("/shopping-lists/{listId}/members")
    ResponseEntity<MemberState> roster(@PathVariable long listId) {
        return privateResponse(membership.roster(actor(), listId));
    }

    @PostMapping("/shopping-lists/{listId}/members/invitation")
    ResponseEntity<Invitation> issue(
            @PathVariable long listId, @RequestBody(required = false) InviteInput input) {
        return privateResponse(
                membership.issue(actor(), listId, input == null ? null : input.inviterName()));
    }

    @DeleteMapping("/shopping-lists/{listId}/members/invitation")
    ResponseEntity<MemberState> cancel(@PathVariable long listId) {
        return privateResponse(membership.cancel(actor(), listId));
    }

    @DeleteMapping("/shopping-lists/{listId}/members/{membershipId}")
    ResponseEntity<MemberState> revoke(@PathVariable long listId, @PathVariable long membershipId) {
        return privateResponse(membership.revoke(actor(), listId, membershipId));
    }

    @DeleteMapping("/shopping-lists/{listId}/membership")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void leave(@PathVariable long listId) {
        membership.leave(actor(), listId);
    }

    @GetMapping("/shopping-invitations/preview")
    ResponseEntity<Preview> preview(
            @RequestHeader(value = "X-Jausi-Invitation-Code", required = false) String code) {
        return privateResponse(membership.preview(code));
    }

    @PostMapping("/shopping-invitations/accept")
    ResponseEntity<Accepted> accept(@RequestBody AcceptInput input) {
        return privateResponse(
                membership.accept(
                        actor(),
                        input == null ? null : input.code(),
                        input != null && Boolean.TRUE.equals(input.viaLink())));
    }

    private long actor() {
        long id = account.id();
        access.requireEnabled();
        if (id <= 0) throw ApiException.notFound("Shopping membership not found.");
        return id;
    }

    private static <T> ResponseEntity<T> privateResponse(T value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }

    record Member(long id, String email) {}

    record MemberState(List<Member> members, Instant invitationExpiresAt) {}

    record Invitation(String code, Instant expiresAt) {}

    record InviteInput(String inviterName) {}

    record Preview(String listName, String inviterName) {}

    record AcceptInput(String code, Boolean viaLink) {}

    record Accepted(long listId) {}
}
