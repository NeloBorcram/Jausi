package at.jausi.account;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** The account of this read comes exclusively from CurrentAccount. */
@RestController
class PersonalSessionController {
    private final CurrentAccount current;
    private final PersonalSessionOverview sessions;

    PersonalSessionController(CurrentAccount current, PersonalSessionOverview sessions) {
        this.current = current;
        this.sessions = sessions;
    }

    @GetMapping("/api/account/sessions")
    ResponseEntity<PersonalSessionOverview.Overview> overview(HttpServletRequest request) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(sessions.read(current.get(), request));
    }
}
