package at.jausi.account;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;

/** Creating the local service performs no mutation; the controller separately gates every call. */
@Configuration
class PersonalSessionRevocationConfiguration {
    @Bean
    PersonalSessionRevocation personalSessionRevocation(
            FindByIndexNameSessionRepository<? extends Session> sessions) {
        return new PersonalSessionRevocation(sessions);
    }
}
