package at.jausi.devdata;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Stops the start when the demo profile is combined with the Azure profile: demo data with a known
 * password must never reach production.
 */
@Component
@Profile("demo & azure")
class DemoNotInProduction {
    DemoNotInProduction() {
        throw new IllegalStateException(
                "The profile 'demo' must not be active together with 'azure'.");
    }
}
