package at.jausi.account;

import at.jausi.web.ApiException;
import java.util.ArrayList;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class PersonalAccessTokenController {
    private final PersonalAccessTokenService access;

    PersonalAccessTokenController(PersonalAccessTokenService access) {
        this.access = access;
    }

    @GetMapping("/api/account/personal-access-tokens")
    ResponseEntity<PersonalAccessTokenService.Listing> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(access.list());
    }

    @PostMapping("/api/account/personal-access-tokens")
    ResponseEntity<PersonalAccessTokenService.Issued> issue(@RequestBody JsonNode request) {
        if (request == null
                || !request.isObject()
                || request.size() != 3
                || !request.path("name").isTextual()
                || !request.path("scopes").isArray()
                || !request.path("validityHours").isIntegralNumber()
                || !request.path("validityHours").canConvertToInt())
            throw ApiException.validation("other", "INVALID");
        var scopes = new ArrayList<String>();
        for (JsonNode scope : request.path("scopes")) {
            if (!scope.isTextual()) throw ApiException.validation("other", "INVALID");
            scopes.add(scope.asString());
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(
                        access.issue(
                                request.path("name").asString(),
                                scopes,
                                request.path("validityHours").intValue()));
    }

    @DeleteMapping("/api/account/personal-access-tokens/{id}")
    ResponseEntity<Void> revoke(@PathVariable UUID id) {
        access.revoke(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/admin/personal-access-tokens")
    ResponseEntity<PersonalAccessTokenService.Listing> legacyList() {
        access.requireAdministrator();
        return list();
    }

    @PostMapping("/api/admin/personal-access-tokens")
    ResponseEntity<PersonalAccessTokenService.Issued> legacyIssue(@RequestBody JsonNode request) {
        access.requireAdministrator();
        return issue(request);
    }

    @DeleteMapping("/api/admin/personal-access-tokens/{id}")
    ResponseEntity<Void> legacyRevoke(@PathVariable UUID id) {
        access.requireAdministrator();
        return revoke(id);
    }

    @GetMapping("/api/admin/personal-access-token-policy")
    ResponseEntity<PersonalAccessTokenRolePolicy.View> policy() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(access.adminPolicy());
    }

    @PutMapping("/api/admin/personal-access-token-policy")
    ResponseEntity<PersonalAccessTokenRolePolicy.View> changePolicy(@RequestBody JsonNode request) {
        if (request == null
                || !request.isObject()
                || request.size() != 2
                || !request.path("roles").isArray()
                || !request.path("revision").isIntegralNumber()
                || !request.path("revision").canConvertToLong())
            throw ApiException.validation("other", "INVALID");
        var roles = new ArrayList<AppRole>();
        for (JsonNode role : request.path("roles")) {
            if (!role.isTextual()) throw ApiException.validation("other", "INVALID");
            try {
                roles.add(AppRole.valueOf(role.asString()));
            } catch (IllegalArgumentException ex) {
                throw ApiException.validation("other", "INVALID");
            }
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(access.changePolicy(roles, request.path("revision").longValue()));
    }
}
