package at.jausi.support;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Reusable fixture for NFR-06 "a second account sees nothing": the owner creates data, the other
 * account must not see it. Use from any {@link ApiTest}:
 *
 * <pre>{@code
 * TwoAccounts accounts = TwoAccounts.register(port);
 * accounts.owner().client().put("/api/pantry/1", null);
 * accounts.assertOtherSeesNothing("/api/pantry", "Tomate");
 * accounts.assertOtherGetsNotFound("/api/recipes/" + recipeId);
 * }</pre>
 */
public record TwoAccounts(TestAccount owner, TestAccount other) {
    public static TwoAccounts register(int port) {
        return new TwoAccounts(TestAccount.register(port), TestAccount.register(port));
    }

    /**
     * The other account reads {@code path}: either 404, or a successful response that contains none
     * of the owner's markers (e.g. recipe name, ingredient name, e-mail).
     */
    public void assertOtherSeesNothing(String path, String... ownerMarkers) {
        ApiResponse response = other.client().get(path);
        assertThat(response.status())
                .as("GET %s by the other account: %s", path, response)
                .isIn(200, 404);
        for (String marker : ownerMarkers) {
            assertThat(response.body())
                    .as("GET %s by the other account", path)
                    .doesNotContain(marker);
        }
        assertThat(response.body())
                .as("GET %s by the other account", path)
                .doesNotContain(owner.email());
    }

    /** A single resource of the owner is answered for the other account as if it did not exist. */
    public void assertOtherGetsNotFound(String path) {
        ApiResponse response = other.client().get(path);
        assertThat(response.status())
                .as("GET %s by the other account: %s", path, response)
                .isEqualTo(404);
        assertThat(response.errorCode()).isEqualTo("NOT_FOUND");
    }
}
