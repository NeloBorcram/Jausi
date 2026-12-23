package at.jausi.account;

import java.util.EnumSet;
import java.util.HashSet;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/** Only client-scoped role representations from the expected client are authoritative. */
final class KeycloakRoleResponse {
    private KeycloakRoleResponse() {}

    static Set<AppRole> roles(JsonNode response, String clientUuid) {
        if (response == null || !response.isArray() || clientUuid == null || clientUuid.isBlank()) {
            return Set.of();
        }
        var seen = new HashSet<String>();
        var result = EnumSet.noneOf(AppRole.class);
        for (int i = 0; i < response.size(); i++) {
            JsonNode role = response.get(i);
            if (!role.isObject()
                    || !role.path("name").isString()
                    || role.path("name").asString().isBlank()
                    || !role.path("clientRole").isBoolean()
                    || !role.path("clientRole").asBoolean()
                    || !role.path("containerId").isString()
                    || !clientUuid.equals(role.path("containerId").asString())) {
                return Set.of();
            }
            String name = role.path("name").asString();
            if (!seen.add(name)) return Set.of();
            for (AppRole known : AppRole.values()) {
                if (known.name().equals(name)) result.add(known);
            }
        }
        return Set.copyOf(result);
    }
}
