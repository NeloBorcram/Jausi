package at.jausi.account;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
class RolePermissionsController {
    private final CurrentRoles current;

    RolePermissionsController(CurrentRoles current) {
        this.current = current;
    }

    @GetMapping("/api/auth/permissions")
    Permissions permissions() {
        return new Permissions(current.roles().stream().sorted().toList());
    }

    record Permissions(List<AppRole> roles) {}
}
