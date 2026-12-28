package at.jausi.household;

import at.jausi.account.CurrentAccount;
import at.jausi.web.Language;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/household")
class HouseholdController {
    private final HouseholdService household;
    private final CurrentAccount account;

    HouseholdController(HouseholdService household, CurrentAccount account) {
        this.household = household;
        this.account = account;
    }

    @GetMapping
    HouseholdService.State state() {
        return household.state(account.id());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    HouseholdService.State create(@RequestBody Name input) {
        return household.create(account.id(), input == null ? null : input.name());
    }

    @PutMapping
    HouseholdService.State rename(@RequestBody Name input) {
        return household.rename(account.id(), input == null ? null : input.name());
    }

    @DeleteMapping
    HouseholdService.State disband() {
        return household.disband(account.id());
    }

    @DeleteMapping("/membership")
    HouseholdService.State leave() {
        return household.leave(account.id());
    }

    @DeleteMapping("/members/{memberId}")
    HouseholdService.State remove(@PathVariable long memberId) {
        return household.remove(account.id(), memberId);
    }

    @PostMapping("/invitation")
    ResponseEntity<HouseholdService.Invitation> invite() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(household.invite(account.id()));
    }

    @DeleteMapping("/invitation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revoke() {
        household.revoke(account.id());
    }

    @GetMapping("/invitation/preview")
    ResponseEntity<Name> preview(
            @RequestHeader(value = "X-Jausi-Invitation-Code", required = false) String code) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new Name(household.preview(code)));
    }

    @PostMapping("/accept")
    HouseholdService.State accept(@RequestBody Accept input) {
        return household.accept(account.id(), input == null ? null : input.code());
    }

    @GetMapping("/pantry")
    List<HouseholdService.PantryEntry> pantry() {
        return household.pantry(account.id(), Language.current());
    }

    @PutMapping("/pantry/{ingredientId}")
    HouseholdService.PantryEntry add(@PathVariable long ingredientId) {
        return household.save(account.id(), ingredientId, false, Language.current());
    }

    @PutMapping("/pantry/{ingredientId}/used-up")
    HouseholdService.PantryEntry useUp(@PathVariable long ingredientId) {
        return household.save(account.id(), ingredientId, true, Language.current());
    }

    @DeleteMapping("/pantry/{ingredientId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long ingredientId) {
        household.delete(account.id(), ingredientId);
    }

    record Name(String name) {}

    record Accept(String code) {
        @Override
        public String toString() {
            return "Household acceptance (secret redacted)";
        }
    }
}
