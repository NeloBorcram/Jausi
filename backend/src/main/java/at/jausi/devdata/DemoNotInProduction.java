package at.jausi.devdata;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Refuses test-only data profiles on identity or deployed HTTPS environments. */
@Component
@Profile("demo | dev")
class DemoNotInProduction {
    DemoNotInProduction(
            Environment environment,
            @Value("${server.servlet.session.cookie.secure:false}") boolean secureCookies,
            @Value("${jausi.identity.enabled:false}") boolean identityEnabled) {
        if (secureCookies || identityEnabled || environment.matchesProfiles("azure", "identity")) {
            throw new IllegalStateException("Demo and dev data are local-only.");
        }
    }
}
