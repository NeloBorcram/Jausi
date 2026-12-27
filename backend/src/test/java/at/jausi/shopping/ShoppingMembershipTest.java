package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import at.jausi.support.TwoAccounts;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

/** Membership acceptance, bounded authority and single-use invitations over the real API. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingMembershipTest {
    private static final String LISTS = "/api/shopping-lists";
    private static final String ACCEPT = "/api/shopping-invitations/accept";
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void enableFeature() {
        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 1 where feature_key = 'shopping-list'");
    }

    @AfterEach
    void restoreSeed() {
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 0, enabled_at = null where feature_key = 'shopping-list'");
    }

    private static JsonNode success(ApiResponse response, int status) {
        assertThat(response.status()).as(response.toString()).isEqualTo(status);
        return response.json();
    }

    private static String create(ApiClient client, String name) {
        return LISTS
                + "/"
                + success(client.post(LISTS, Map.of("name", name)), 201).path("id").asLong();
    }

    private static String invite(ApiClient owner, String list) {
        ApiResponse response = owner.post(list + "/members/invitation", Map.of());
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store");
        return success(response, 200).path("code").asString();
    }

    @Test
    void membersCanCollaborateButNeverManageOwnerOrPrivateData() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient editor = accounts.other().client();
        String path = create(owner, "Weekend shop");
        String privateList = create(owner, "Private shop");
        String code = invite(owner, path);
        assertThat(success(owner.get(path + "/members"), 200).path("members").size()).isZero();
        assertThat(editor.get(path).status()).isEqualTo(404);
        assertThat(success(editor.post(ACCEPT, Map.of("code", code)), 200).path("listId").asLong())
                .isEqualTo(Long.parseLong(path.substring(path.lastIndexOf('/') + 1)));
        assertThat(success(editor.get(LISTS), 200).get(0).path("access").asString())
                .isEqualTo("EDITOR");
        assertThat(success(editor.get(path), 200).path("access").asString()).isEqualTo("EDITOR");
        JsonNode list =
                success(
                        editor.post(
                                path + "/items",
                                Map.of(
                                        "items",
                                        List.of(Map.of("name", "Milk", "category", "DAIRY")))),
                        200);
        assertThat(list.path("access").asString()).isEqualTo("EDITOR");
        String item = path + "/items/" + list.path("items").get(0).path("id").asLong();
        success(editor.send("PATCH", item, Map.of("checked", true), true), 200);
        assertThat(success(owner.get(path), 200).path("items").get(0).path("checked").asBoolean())
                .isTrue();
        success(
                editor.put(
                        item,
                        Map.of(
                                "category",
                                "DAIRY",
                                "quantityText",
                                "one carton",
                                "checked",
                                false)),
                200);
        assertThat(
                        success(owner.get(path), 200)
                                .path("items")
                                .get(0)
                                .path("quantityText")
                                .asString())
                .isEqualTo("one carton");
        assertThat(editor.get(privateList).status()).isEqualTo(404);
        assertThat(editor.put(path, Map.of("name", "Renamed")).status()).isEqualTo(404);
        assertThat(editor.delete(path).status()).isEqualTo(404);
        assertThat(editor.get(path + "/members").status()).isEqualTo(404);
        assertThat(editor.post(path + "/members/invitation", Map.of()).status()).isEqualTo(404);
        JsonNode members = success(owner.get(path + "/members"), 200).path("members");
        assertThat(members.size()).isEqualTo(1);
        assertThat(members.get(0).path("email").asString()).isEqualTo(accounts.other().email());
        long memberId = members.get(0).path("id").asLong();
        assertThat(editor.delete(path + "/members/" + memberId).status()).isEqualTo(404);
        success(owner.delete(path + "/members/" + memberId), 200);
        assertThat(editor.get(path).status()).isEqualTo(404);
        assertThat(editor.send("PATCH", item, Map.of("checked", true), true).status())
                .isEqualTo(404);
        assertThat(success(editor.get(LISTS), 200).size()).isZero();
    }

    @Test
    void invitationsAreOneUseRevocableExpiringAndContainNoStoredSecret() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient editor = accounts.other().client();
        ApiClient stranger = TestAccount.register(port).client();
        String path = create(owner, "Shared");
        String first = invite(owner, path);
        String second = invite(owner, path);
        assertThat(second).isNotEqualTo(first);
        assertThat(editor.post(ACCEPT, Map.of("code", first)).status()).isEqualTo(404);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from shopping_list_invitation where token_hash = ?",
                                Long.class,
                                second))
                .isZero();
        success(owner.delete(path + "/members/invitation"), 200);
        assertThat(editor.post(ACCEPT, Map.of("code", second)).status()).isEqualTo(404);
        String expired = invite(owner, path);
        jdbc.update(
                "update shopping_list_invitation set expires_at = now() - interval '1 minute' where list_id = ?",
                Long.parseLong(path.substring(path.lastIndexOf('/') + 1)));
        assertThat(editor.post(ACCEPT, Map.of("code", expired)).status()).isEqualTo(404);
        String valid = invite(owner, path);
        success(editor.post(ACCEPT, Map.of("code", valid)), 200);
        assertThat(stranger.post(ACCEPT, Map.of("code", valid)).status()).isEqualTo(404);
        assertThat(editor.delete(path + "/membership").status()).isEqualTo(204);
        assertThat(editor.get(path).status()).isEqualTo(404);
        assertThat(owner.get(path).status()).isEqualTo(200);
    }

    @Test
    void ownerCannotAcceptOwnCodeAndAllMembershipRoutesRespectFeatureGrant() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        String path = create(owner, "Private");
        String token = invite(owner, path);
        assertThat(owner.post(ACCEPT, Map.of("code", token)).status()).isEqualTo(409);
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 1 where feature_key = 'shopping-list'");
        assertThat(accounts.other().client().post(ACCEPT, Map.of("code", token)).status())
                .isEqualTo(404);
        assertThat(owner.get(path + "/members").status()).isEqualTo(404);
    }
}
