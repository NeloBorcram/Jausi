package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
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

/** A public preview is not an edit capability; joining remains a separate authenticated action. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class ShoppingInvitationLinkTest {
    private static final String LISTS = "/api/shopping-lists";
    private static final String PREVIEW = "/api/shopping-invitations/preview";
    private static final String ACCEPT = "/api/shopping-invitations/accept";
    private static final String HEADER = "X-Jausi-Invitation-Code";

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void enableFeatures() {
        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 1"
                        + " where feature_key in ('shopping-list', 'household')");
    }

    @AfterEach
    void restoreSeed() {
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 0, enabled_at = null"
                        + " where feature_key in ('shopping-list', 'household')");
    }

    @Test
    void previewRevealsOnlyInvitationMetadataAndNeverJoinsWithoutExplicitAuthentication() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient recipient = accounts.other().client();
        String list = create(owner, "Weekend shop");
        String privateList = create(owner, "Personal list");
        addItem(owner, list);
        String code = inviteNamed(owner, list, "Sam");
        assertThat(code).matches("[A-Za-z0-9_-]{43}");

        ApiClient anonymous = new ApiClient(port).header(HEADER, code);
        ApiResponse response = anonymous.get(PREVIEW);
        JsonNode preview = success(response, 200);
        assertThat(preview.size()).isEqualTo(2);
        assertThat(preview.path("listName").asString()).isEqualTo("Weekend shop");
        assertThat(preview.path("inviterName").asString()).isEqualTo("Sam");
        assertThat(response.body())
                .doesNotContain(accounts.owner().email(), "Private item", "Personal list", code);
        assertThat(response.headers().firstValue("cache-control"))
                .hasValueSatisfying(header -> assertThat(header).contains("no-store"));
        assertThat(response.headers().allValues("set-cookie")).isEmpty();
        assertThat(anonymous.get(list).status()).isEqualTo(401);
        assertThat(anonymous.post(ACCEPT, Map.of("code", code)).status()).isEqualTo(401);
        assertThat(recipient.header(HEADER, code).get(PREVIEW).status()).isEqualTo(200);
        assertThat(recipient.get(list).status()).isEqualTo(404);
        assertThat(success(owner.get(list + "/members"), 200).path("members").size()).isZero();
        assertThat(recipient.send("POST", ACCEPT, Map.of("code", code), false).status())
                .isEqualTo(403);

        assertThat(
                        success(recipient.post(ACCEPT, Map.of("code", code)), 200)
                                .path("listId")
                                .asLong())
                .isEqualTo(id(list));
        assertThat(recipient.get(list).status()).isEqualTo(200);
        assertThat(recipient.get(privateList).status()).isEqualTo(404);
        assertThat(anonymous.get(PREVIEW).status()).isEqualTo(404);
    }

    @Test
    void previewFailsClosedForInvalidExpiredRevokedAndRotatedCodes() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient recipient = accounts.other().client();
        String list = create(owner, "Shared");
        assertThat(new ApiClient(port).get(PREVIEW).status()).isEqualTo(404);
        assertThat(new ApiClient(port).header(HEADER, "a".repeat(43)).get(PREVIEW).status())
                .isEqualTo(404);
        String first = invite(owner, list);
        String replacement = invite(owner, list);
        assertThat(replacement).isNotEqualTo(first);
        assertThat(preview(first).status()).isEqualTo(404);
        assertThat(success(preview(replacement), 200).path("inviterName").isNull()).isTrue();
        jdbc.update(
                "update shopping_list_invitation set expires_at = now() - interval '1 minute' where list_id = ?",
                id(list));
        assertThat(preview(replacement).status()).isEqualTo(404);
        String revoked = invite(owner, list);
        success(owner.delete(list + "/members/invitation"), 200);
        assertThat(preview(revoked).status()).isEqualTo(404);
        String hidden = inviteNamed(owner, list, "Sam");
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 2 where feature_key = 'household'");
        assertThat(preview(hidden).status()).isEqualTo(404);
        assertThat(recipient.post(ACCEPT, Map.of("code", hidden)).status()).isEqualTo(404);
        String legacy = invite(owner, list);
        success(recipient.post(ACCEPT, Map.of("code", legacy)), 200);
    }

    @Test
    void sharedSummaryRemainsVisibleAfterCheckingAndArchivingUntilMembershipIsRemoved() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient recipient = accounts.other().client();
        String list = create(owner, "Family shopping");
        String privateList = create(owner, "Personal");
        assertShared(owner, list, false);
        String code = invite(owner, list);
        assertShared(owner, list, false);
        success(recipient.post(ACCEPT, Map.of("code", code)), 200);
        assertShared(owner, list, true);
        assertShared(recipient, list, true);
        assertShared(owner, privateList, false);
        long item = addItem(owner, list);
        success(
                recipient.send("PATCH", list + "/items/" + item, Map.of("checked", true), true),
                200);
        assertShared(owner, list, true);
        assertShared(recipient, list, true);
        success(owner.post(list + "/finish", Map.of()), 200);
        assertThat(assertShared(owner, list, true).path("archived").asBoolean()).isTrue();
        assertThat(assertShared(recipient, list, true).path("archived").asBoolean()).isTrue();

        // The enhanced invitation flag must not erase a member's existing access.
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 2 where feature_key = 'household'");
        assertThat(recipient.get(list).status()).isEqualTo(200);
        assertShared(owner, list, true);
        assertShared(recipient, list, true);
        assertThat(recipient.delete(list + "/membership").status()).isEqualTo(204);
        assertShared(owner, list, false);
        assertThat(success(recipient.get(LISTS), 200).size()).isZero();
    }

    private static JsonNode assertShared(ApiClient client, String list, boolean shared) {
        JsonNode summaries = success(client.get(LISTS), 200);
        for (JsonNode summary : summaries) {
            if (summary.path("id").asLong() == id(list)) {
                assertThat(summary.path("shared").isBoolean()).isTrue();
                assertThat(summary.path("shared").asBoolean()).isEqualTo(shared);
                return summary;
            }
        }
        throw new AssertionError("Expected list summary missing: " + list);
    }

    private ApiResponse preview(String code) {
        return new ApiClient(port).header(HEADER, code).get(PREVIEW);
    }

    private static String create(ApiClient client, String name) {
        return LISTS
                + "/"
                + success(client.post(LISTS, Map.of("name", name)), 201).path("id").asLong();
    }

    private static long id(String list) {
        return Long.parseLong(list.substring(list.lastIndexOf('/') + 1));
    }

    private static long addItem(ApiClient owner, String list) {
        return success(
                        owner.post(
                                list + "/items",
                                Map.of(
                                        "items",
                                        List.of(
                                                Map.of(
                                                        "name",
                                                        "Private item",
                                                        "category",
                                                        "PANTRY")))),
                        200)
                .path("items")
                .get(0)
                .path("id")
                .asLong();
    }

    private static String invite(ApiClient owner, String list) {
        return success(owner.post(list + "/members/invitation", Map.of()), 200)
                .path("code")
                .asString();
    }

    private static String inviteNamed(ApiClient owner, String list, String inviterName) {
        return success(
                        owner.post(
                                list + "/members/invitation", Map.of("inviterName", inviterName)),
                        200)
                .path("code")
                .asString();
    }

    private static JsonNode success(ApiResponse response, int status) {
        assertThat(response.status()).as(response.toString()).isEqualTo(status);
        return response.json();
    }
}
