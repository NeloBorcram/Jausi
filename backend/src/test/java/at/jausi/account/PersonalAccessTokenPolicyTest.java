package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PersonalAccessTokenPolicyTest {
    @Test
    void selectsOnlyDeclaredMethodsAndPaths() {
        assertThat(PersonalAccessTokenPolicy.required("GET", "/api/ingredients"))
                .isEqualTo("ingredients:read");
        assertThat(PersonalAccessTokenPolicy.required("PUT", "/api/pantry/17"))
                .isEqualTo("pantry:write");
        assertThat(PersonalAccessTokenPolicy.required("GET", "/api/recipes/17"))
                .isEqualTo("recipes:read");
        assertThat(PersonalAccessTokenPolicy.required("DELETE", "/api/recipes/17"))
                .isEqualTo("recipes:write");
        assertThat(PersonalAccessTokenPolicy.required("GET", "/api/admin/users")).isNull();
        assertThat(PersonalAccessTokenPolicy.required("POST", "/api/admin/personal-access-tokens"))
                .isNull();
        assertThat(PersonalAccessTokenPolicy.required("POST", "/api/session")).isNull();
        assertThat(PersonalAccessTokenPolicy.required("POST", "/api/household/invitation"))
                .isNull();
        assertThat(PersonalAccessTokenPolicy.required("GET", "/api/pantry/../admin/users"))
                .isNull();
        assertThat(PersonalAccessTokenPolicy.required("GET", "/api/recipes/1%2Fedit")).isNull();
    }

    @Test
    void scopesHaveNoWildcardOrAdministrativePermission() {
        assertThat(
                        PersonalAccessTokenPolicy.required(
                                "POST", "/api/account/personal-access-tokens"))
                .isNull();
        assertThat(
                        PersonalAccessTokenPolicy.required(
                                "PUT", "/api/admin/personal-access-token-policy"))
                .isNull();
        assertThat(PersonalAccessTokenPolicy.scopes())
                .hasSize(9)
                .doesNotContain("*", "admin:write");
    }
}
