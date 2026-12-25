package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** The account of this read comes exclusively from CurrentAccount. */
@RestController
class PersonalSessionController {
    private final CurrentAccount current;
    private final PersonalSessionOverview sessions;
    private final boolean canRevokeOthers;

    @Autowired
    PersonalSessionController(
            CurrentAccount current,
            PersonalSessionOverview sessions,
            @Value("${jausi.sessions.revocation-enabled:false}") boolean enabled,
            @Value("${jausi.deployment.environment:UNKNOWN}") String environment,
            @Value("${jausi.deployment.protected-staging:false}") boolean protectedStaging,
            @Value("${jausi.sessions.production-approved:false}") boolean productionApproved) {
        this.current = current;
        this.sessions = sessions;
        this.canRevokeOthers =
                PersonalSessionRevocationController.permitted(
                        enabled, environment, protectedStaging, productionApproved);
    }

    PersonalSessionController(
            CurrentAccount current,
            PersonalSessionOverview sessions,
            boolean enabled,
            String environment,
            boolean protectedStaging) {
        this(current, sessions, enabled, environment, protectedStaging, false);
    }

    PersonalSessionController(CurrentAccount current, PersonalSessionOverview sessions) {
        this(current, sessions, false, "UNKNOWN", false);
    }

    @GetMapping("/api/account/sessions")
    ResponseEntity<Overview> overview(HttpServletRequest request) {
        var snapshot = sessions.read(current.get(), request);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new Overview(snapshot.sessions(), snapshot.truncated(), canRevokeOthers));
    }

    record Overview(
            List<PersonalSessionOverview.Summary> sessions,
            boolean truncated,
            boolean canRevokeOthers) {}
}
