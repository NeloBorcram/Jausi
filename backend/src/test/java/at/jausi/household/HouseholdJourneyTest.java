package at.jausi.household;

import static org.assertj.core.api.Assertions.assertThat;

import at.jausi.support.ApiClient;
import at.jausi.support.ApiResponse;
import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import at.jausi.support.TwoAccounts;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Household membership and pantry boundary over HTTP, using independent authenticated sessions. */
@ApiTest
@TestPropertySource(properties = "jausi.experience.full=true")
class HouseholdJourneyTest {
    private static final String HOME = "/api/household";
    private static final String INVITE = HOME + "/invitation";
    private static final String ACCEPT = HOME + "/accept";
    private static final String PANTRY = HOME + "/pantry";
    private static final String PERSONAL = "/api/pantry";
    private static final long TOMATO = 1;
    private static final long RICE = 108;
    private static final long PAPRIKA = 188;

    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void enableFeature() {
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
    void creationAndJoiningRequireConsentAndOnlyTheOwnerManagesMembership() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient member = accounts.other().client();
        TestAccount unrelated = TestAccount.register(port);
        ApiClient stranger = unrelated.client();

        assertThat(new ApiClient(port).get(HOME).status()).isEqualTo(401);
        assertNoHousehold(owner);
        assertNoHousehold(member);
        assertThat(owner.send("POST", HOME, Map.of("name", "Our home"), false).status())
                .isEqualTo(403);
        JsonNode created = create(owner, "Our home");
        assertThat(created.path("id").asLong()).isPositive();
        assertThat(created.path("name").asString()).isEqualTo("Our home");
        assertThat(created.path("role").asString()).isEqualTo("OWNER");
        assertThat(created.path("sharedPantryAvailable").asBoolean()).isFalse();
        assertThat(created.path("members").size()).isEqualTo(1);
        assertThat(created.path("members").get(0).path("email").asString())
                .isEqualTo(accounts.owner().email());
        assertThat(owner.post(HOME, Map.of("name", "Second home")).status()).isEqualTo(409);

        String code = invite(owner);
        assertNoHousehold(member);
        assertNoHousehold(stranger);
        assertThat(member.send("POST", ACCEPT, Map.of("code", code), false).status())
                .isEqualTo(403);
        assertThat(owner.post(ACCEPT, Map.of("code", code)).status()).isEqualTo(409);
        JsonNode joined = household(member.post(ACCEPT, Map.of("code", code)), 200);
        assertThat(joined.path("id").asLong()).isEqualTo(created.path("id").asLong());
        assertThat(joined.path("role").asString()).isEqualTo("MEMBER");
        assertThat(joined.path("sharedPantryAvailable").asBoolean()).isTrue();
        assertThat(joined.path("members").size()).isEqualTo(2);
        assertThat(memberId(joined, accounts.owner().email())).isPositive();
        assertThat(memberId(joined, accounts.other().email())).isPositive();
        assertThat(stranger.post(ACCEPT, Map.of("code", code)).status()).isEqualTo(404);
        assertThat(member.post(HOME, Map.of("name", "Second home")).status()).isEqualTo(409);

        assertThat(member.put(HOME, Map.of("name", "Unauthorized name")).status()).isIn(403, 404);
        assertThat(member.post(INVITE, Map.of()).status()).isIn(403, 404);
        assertThat(member.delete(INVITE).status()).isIn(403, 404);
        long ownerId = memberId(joined, accounts.owner().email());
        assertThat(member.delete(HOME + "/members/" + ownerId).status()).isIn(403, 404);
        assertThat(member.delete(HOME).status()).isIn(403, 404);
        assertNoHousehold(stranger);
        assertThat(stranger.get(HOME).body()).doesNotContain("Our home", accounts.owner().email());
        JsonNode renamed = household(owner.put(HOME, Map.of("name", "New name")), 200);
        assertThat(renamed.path("name").asString()).isEqualTo("New name");
        assertThat(household(member.get(HOME), 200).path("name").asString()).isEqualTo("New name");
        assertThat(household(owner.get(HOME), 200).path("members").size()).isEqualTo(2);

        // A member is a household member, not the owner of the other account's shopping lists.
        long privateList =
                success(owner.post("/api/shopping-lists", Map.of("name", "Private list")), 201)
                        .path("id")
                        .asLong();
        assertThat(member.get("/api/shopping-lists/" + privateList).status()).isEqualTo(404);
    }

    @Test
    void invitationsRotateExpireAndAreRevocableWithoutStoringTheCapability() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient member = accounts.other().client();
        long id = create(owner, "Shared home").path("id").asLong();
        String first = invite(owner);
        String second = invite(owner);
        assertThat(second).isNotEqualTo(first);
        assertThat(member.post(ACCEPT, Map.of("code", first)).status()).isEqualTo(404);
        String storedHash =
                jdbc.queryForObject(
                        "select token_hash from household_invitation where household_id = ?",
                        String.class,
                        id);
        assertThat(storedHash).isNotEqualTo(second).matches("[a-f0-9]{64}");
        assertThat(owner.get(HOME).body()).doesNotContain(first, second);

        assertThat(owner.delete(INVITE).status()).isEqualTo(204);
        assertThat(member.post(ACCEPT, Map.of("code", second)).status()).isEqualTo(404);
        String expired = invite(owner);
        jdbc.update(
                "update household_invitation set expires_at = now() - interval '1 minute'"
                        + " where household_id = ?",
                id);
        assertThat(member.post(ACCEPT, Map.of("code", expired)).status()).isEqualTo(404);
        assertNoHousehold(member);
        assertThat(household(owner.get(HOME), 200).path("members").size()).isEqualTo(1);

        // Joining a second household does not consume that household's valid invitation.
        ApiClient secondOwner = TestAccount.register(port).client();
        create(secondOwner, "Other home");
        String otherCode = invite(secondOwner);
        household(member.post(ACCEPT, Map.of("code", invite(owner))), 200);
        assertThat(member.post(ACCEPT, Map.of("code", otherCode)).status()).isEqualTo(409);
        ApiClient eligible = TestAccount.register(port).client();
        household(eligible.post(ACCEPT, Map.of("code", otherCode)), 200);
    }

    @Test
    void publicInvitationPreviewDisclosesOnlyTheHouseholdNameAndRequiresExplicitAcceptance() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient member = accounts.other().client();
        create(owner, "Weekend kitchen");
        String code = invite(owner);
        String preview = HOME + "/invitation/preview";
        ApiClient anonymous = new ApiClient(port).header("X-Jausi-Invitation-Code", code);
        ApiResponse response = anonymous.get(preview);
        JsonNode metadata = success(response, 200);
        assertThat(metadata.size()).isEqualTo(1);
        assertThat(metadata.path("name").asString()).isEqualTo("Weekend kitchen");
        assertThat(response.body()).doesNotContain(code, accounts.owner().email());
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store");
        assertThat(response.headers().allValues("set-cookie")).isEmpty();
        assertThat(new ApiClient(port).get(preview).status()).isEqualTo(404);
        assertNoHousehold(member);
        assertThat(anonymous.get(PANTRY).status()).isEqualTo(401);
        assertThat(anonymous.post(ACCEPT, Map.of("code", code)).status()).isIn(401, 403);
        household(member.post(ACCEPT, Map.of("code", code)), 200);
        assertThat(anonymous.get(preview).status()).isEqualTo(404);
    }

    @Test
    void pantryIsLiveForMembersOnlyAndNeverMixedWithPersonalPantries() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient member = accounts.other().client();
        ApiClient stranger = TestAccount.register(port).client();
        success(owner.put(PERSONAL + "/" + TOMATO, null), 200);
        success(member.put(PERSONAL + "/" + PAPRIKA, null), 200);
        create(owner, "Kitchen");
        assertThat(owner.get(PANTRY).status()).isEqualTo(404);
        assertThat(owner.put(PANTRY + "/" + RICE, null).status()).isEqualTo(404);
        household(member.post(ACCEPT, Map.of("code", invite(owner))), 200);
        assertThat(ids(owner, PANTRY)).isEmpty();
        assertThat(ids(member, PANTRY)).isEmpty();
        assertThat(stranger.get(PANTRY).status()).isEqualTo(404);
        assertThat(stranger.put(PANTRY + "/" + RICE, null).status()).isEqualTo(404);
        assertThat(new ApiClient(port).get(PANTRY).status()).isEqualTo(401);

        success(owner.put(PANTRY + "/" + RICE, null), 200);
        assertThat(ids(member, PANTRY)).containsExactly(RICE);
        success(member.put(PANTRY + "/" + RICE, null), 200);
        assertThat(ids(owner, PANTRY)).containsExactly(RICE);
        assertThat(member.send("PUT", PANTRY + "/" + TOMATO, null, false).status()).isEqualTo(403);
        assertThat(ids(owner, PANTRY)).containsExactly(RICE);
        assertThat(member.put(PANTRY + "/999999", null).status()).isEqualTo(404);
        success(member.put(PANTRY + "/" + RICE + "/used-up", null), 200);
        assertThat(success(owner.get(PANTRY), 200).get(0).path("usedUp").asBoolean()).isTrue();
        success(owner.put(PANTRY + "/" + RICE, null), 200);
        assertThat(success(member.get(PANTRY), 200).get(0).path("usedUp").asBoolean()).isFalse();
        assertThat(member.delete(PANTRY + "/" + RICE).status()).isEqualTo(204);
        assertThat(ids(owner, PANTRY)).isEmpty();

        assertThat(ids(owner, PERSONAL)).containsExactly(TOMATO);
        assertThat(ids(member, PERSONAL)).containsExactly(PAPRIKA);
        assertThat(ids(stranger, PERSONAL)).isEmpty();
    }

    @Test
    void removalLeavingAndDisbandingRevokeAccessImmediately() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient member = accounts.other().client();
        ApiClient third = TestAccount.register(port).client();
        create(owner, "Kitchen");
        household(member.post(ACCEPT, Map.of("code", invite(owner))), 200);
        household(third.post(ACCEPT, Map.of("code", invite(owner))), 200);
        success(owner.put(PANTRY + "/" + RICE, null), 200);
        JsonNode before = household(owner.get(HOME), 200);
        long removedMember = memberId(before, accounts.other().email());
        household(owner.delete(HOME + "/members/" + removedMember), 200);
        assertNoHousehold(member);
        assertThat(member.get(PANTRY).status()).isEqualTo(404);
        assertThat(member.put(PANTRY + "/" + TOMATO, null).status()).isEqualTo(404);
        assertThat(member.delete(PANTRY + "/" + RICE).status()).isEqualTo(404);
        assertThat(ids(third, PANTRY)).containsExactly(RICE);
        assertThat(success(third.delete(HOME + "/membership"), 200).path("household").isNull())
                .isTrue();
        assertThat(third.get(PANTRY).status()).isEqualTo(404);
        assertThat(household(owner.get(HOME), 200).path("sharedPantryAvailable").asBoolean())
                .isFalse();
        assertThat(owner.get(PANTRY).status()).isEqualTo(404);

        // A subsequent explicit invitation can restore access, but not a stale consumed code.
        household(member.post(ACCEPT, Map.of("code", invite(owner))), 200);
        success(owner.put(PERSONAL + "/" + TOMATO, null), 200);
        assertThat(success(owner.delete(HOME), 200).path("household").isNull()).isTrue();
        assertNoHousehold(member);
        assertThat(member.get(PANTRY).status()).isEqualTo(404);
        assertThat(ids(owner, PERSONAL)).containsExactly(TOMATO);
    }

    @Test
    void featureGrantAppliesToAllHouseholdEndpointsAndRestorationPreservesData() {
        TwoAccounts accounts = TwoAccounts.register(port);
        ApiClient owner = accounts.owner().client();
        ApiClient member = accounts.other().client();
        create(owner, "Kitchen");
        household(member.post(ACCEPT, Map.of("code", invite(owner))), 200);
        success(member.put(PANTRY + "/" + RICE, null), 200);
        String outstanding = invite(owner);
        jdbc.update(
                "update experience_flag set audience = 'NONE', revision = 2"
                        + " where feature_key = 'household'");
        assertThat(owner.get(HOME).status()).isEqualTo(404);
        assertThat(owner.put(HOME, Map.of("name", "No")).status()).isEqualTo(404);
        assertThat(owner.delete(HOME).status()).isEqualTo(404);
        assertThat(owner.post(INVITE, Map.of()).status()).isEqualTo(404);
        assertThat(member.delete(HOME + "/membership").status()).isEqualTo(404);
        assertThat(member.get(PANTRY).status()).isEqualTo(404);
        assertThat(member.put(PANTRY + "/" + TOMATO, null).status()).isEqualTo(404);
        assertThat(member.delete(PANTRY + "/" + RICE).status()).isEqualTo(404);
        ApiClient other = TestAccount.register(port).client();
        assertThat(other.post(HOME, Map.of("name", "No")).status()).isEqualTo(404);
        assertThat(other.post(ACCEPT, Map.of("code", outstanding)).status()).isEqualTo(404);
        assertThat(ids(member, PERSONAL)).isEmpty();

        jdbc.update(
                "update experience_flag set audience = 'ALL', revision = 3"
                        + " where feature_key = 'household'");
        assertThat(ids(member, PANTRY)).containsExactly(RICE);
        assertThat(household(owner.get(HOME), 200).path("members").size()).isEqualTo(2);
    }

    private static void assertNoHousehold(ApiClient client) {
        assertThat(success(client.get(HOME), 200).path("household").isNull()).isTrue();
    }

    private static JsonNode create(ApiClient owner, String name) {
        return household(owner.post(HOME, Map.of("name", name)), 201);
    }

    private static String invite(ApiClient owner) {
        ApiResponse issued = owner.post(INVITE, Map.of());
        assertThat(issued.headers().firstValue("cache-control").orElse("")).contains("no-store");
        String code = success(issued, 200).path("code").asString();
        assertThat(code).matches("[A-Za-z0-9_-]{43}");
        return code;
    }

    private static JsonNode household(ApiResponse response, int status) {
        JsonNode result = success(response, status).path("household");
        assertThat(result.isObject()).isTrue();
        return result;
    }

    private static long memberId(JsonNode household, String email) {
        for (JsonNode member : household.path("members")) {
            if (email.equals(member.path("email").asString())) {
                return member.path("id").asLong();
            }
        }
        throw new AssertionError("Expected household member was absent");
    }

    private static List<Long> ids(ApiClient client, String pantry) {
        List<Long> result = new ArrayList<>();
        for (JsonNode row : success(client.get(pantry), 200)) {
            result.add(row.path("ingredientId").asLong());
        }
        return result;
    }

    private static JsonNode success(ApiResponse response, int status) {
        assertThat(response.status()).as(response.toString()).isEqualTo(status);
        return response.json();
    }
}
