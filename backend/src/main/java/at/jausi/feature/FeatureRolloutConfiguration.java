package at.jausi.feature;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

/** Loads a startup-only feature policy from server-owned configuration, never request inputs. */
@Configuration(proxyBeanMethods = false)
class FeatureRolloutConfiguration {
    private static final Set<String> REGISTRY =
            Set.of("developer-preview", PreferenceWizardPolicy.FEATURE);
    private static final int MAX_CONFIGURATION_LENGTH = 21_000;

    @Bean
    FeaturePolicy featurePolicy(Environment environment) {
        try {
            String killSwitch = environment.getProperty("jausi.features.kill-switch", "true");
            String configured = environment.getProperty("jausi.features.rules", "");
            if (configured.length() > MAX_CONFIGURATION_LENGTH) return allOff();
            Map<String, String> rules = new HashMap<>();
            if (!configured.isEmpty()) {
                for (String entry : configured.split(";", -1)) {
                    int separator = entry.indexOf('=');
                    if (separator <= 0
                            || separator != entry.lastIndexOf('=')
                            || !REGISTRY.contains(entry.substring(0, separator))) {
                        return allOff();
                    }
                    String name = entry.substring(0, separator);
                    String rule = entry.substring(separator + 1);
                    if (rules.putIfAbsent(name, rule) != null) return allOff();
                }
            }
            return FeatureConfiguration.parse(REGISTRY, killSwitch, rules).policy();
        } catch (IllegalArgumentException | IllegalStateException unavailable) {
            // Unresolved or malformed server configuration must not enable anything.
            return allOff();
        }
    }

    private static FeaturePolicy allOff() {
        return new FeaturePolicy(true, Map.of());
    }
}
