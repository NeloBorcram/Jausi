package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class KeycloakRoleResponseTest {
    private static final String UUID = "test-client-uuid";
    private final JsonMapper json = JsonMapper.builder().build();

    private String record(String name) {
        return """
        {"name":"%s","clientRole":true,"containerId":"test-client-uuid"}
        """
                .formatted(name)
                .trim();
    }

    @Test
    void acceptsOnlyRecognizedClientRoles() {
        var roles =
                KeycloakRoleResponse.roles(
                        json.readTree(
                                "["
                                        + record("ADMIN")
                                        + ","
                                        + record("DEV")
                                        + ","
                                        + record("unrecognized")
                                        + "]"),
                        UUID);
        assertThat(roles).containsExactlyInAnyOrder(AppRole.ADMIN, AppRole.DEV);
    }

    @Test
    void malformedWrongClientOrDuplicateDenyAll() {
        String good = record("ADMIN");
        for (String bad :
                new String[] {
                    "{}",
                    "null",
                    "[" + good + "," + good + "]",
                    "[" + good + ",{\"name\":\"DEV\"}]",
                    "[" + good.replace(UUID, "wrong-client") + "]",
                    "[" + good.replace("true", "false") + "]",
                    "[" + good.replace("true", "\"true\"") + "]"
                }) {
            assertThat(KeycloakRoleResponse.roles(json.readTree(bad), UUID)).isEmpty();
        }
    }
}
