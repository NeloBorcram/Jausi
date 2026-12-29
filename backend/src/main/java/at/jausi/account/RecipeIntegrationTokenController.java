package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class RecipeIntegrationTokenController {
    private final RecipeIntegrationAccess access;

    RecipeIntegrationTokenController(RecipeIntegrationAccess access) {
        this.access = access;
    }

    record Request(List<String> scopes) {}

    @PostMapping("/api/v1/integration-tokens")
    ResponseEntity<RecipeIntegrationAccess.Issued> issue(
            @RequestBody Request input, HttpServletRequest request) {
        var session = request.getSession(false);
        var issued = access.issue(session == null ? null : session.getId(), input.scopes());
        return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(issued);
    }

    @GetMapping("/api/v1/integration-tokens")
    ResponseEntity<List<RecipeIntegrationAccess.Summary>> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(access.list());
    }

    @DeleteMapping("/api/v1/integration-tokens/{id}")
    ResponseEntity<Void> revoke(@PathVariable UUID id) {
        access.revoke(id);
        return ResponseEntity.noContent().build();
    }
}
