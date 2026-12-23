package at.jausi.account;

import at.jausi.web.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class NormalViewController {
    private final CurrentAccount current;
    private final CurrentRoles roles;
    private final NormalView normal = new NormalView();

    NormalViewController(CurrentAccount current, CurrentRoles roles) {
        this.current = current;
        this.roles = roles;
    }

    @PostMapping("/api/auth/normal-view")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void change(@Valid @RequestBody ChangeRequest change, HttpServletRequest request) {
        long sessionOwnerId = current.get().getId();
        if (Boolean.TRUE.equals(change.enabled())) {
            normal.enable(request.getSession(), sessionOwnerId);
            return;
        }
        if (!Boolean.FALSE.equals(change.enabled())) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, "VALIDATION", "Invalid request.", List.of());
        }
        var session = request.getSession(false);
        if (session == null
                || roles.unsuppressedRoles().stream().noneMatch(role -> role != AppRole.USER)) {
            throw forbidden();
        }
        normal.disable(session, sessionOwnerId);
        if (normal.enabled(session, sessionOwnerId)) throw forbidden();
    }

    private ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Permission denied.", List.of());
    }

    record ChangeRequest(@NotNull Boolean enabled) {}
}
