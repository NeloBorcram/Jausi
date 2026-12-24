"""Independent read-only broker readiness tests."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "infra/identity"))
from google_readiness import validate_google_pair


def snapshot(staging):
    host = "app-staging.jausi.at" if staging else "app.jausi.at"
    return {
        "realm": dict(realm="jausi", enabled=True, verifyEmail=True, duplicateEmailsAllowed=False),
        "provider": dict(alias="google", providerId="google", enabled=staging,
                         trustEmail=False, storeToken=False,
                         firstBrokerLoginFlowAlias="first broker login",
                         config=dict(clientId=("123456789-stage" if staging else "123456789-prod") + ".apps.googleusercontent.com",
                                     defaultScope="openid profile email", useJwksUrl="true", syncMode="IMPORT")),
        "client": dict(clientId="jausi", enabled=True, protocol="openid-connect", publicClient=False,
                       standardFlowEnabled=True, implicitFlowEnabled=False, directAccessGrantsEnabled=False,
                       serviceAccountsEnabled=False,
                       redirectUris=[f"https://{host}/login/oauth2/code/keycloak"], webOrigins=[],
                       attributes={"pkce.code.challenge.method":"S256"}),
        "flow": [
            dict(displayName="Review Profile", providerId="idp-review-profile", requirement="REQUIRED", level=0, index=0, authenticationFlow=False),
            dict(displayName="User creation or linking", requirement="REQUIRED", level=0, index=1, authenticationFlow=True),
            dict(displayName="Create User If Unique", providerId="idp-create-user-if-unique", requirement="ALTERNATIVE", level=1, index=0, authenticationFlow=False),
            dict(displayName="Handle Existing Account", requirement="ALTERNATIVE", level=1, index=1, authenticationFlow=True),
            dict(displayName="Confirm Link Existing Account", providerId="idp-confirm-link", requirement="REQUIRED", level=2, index=0, authenticationFlow=False),
            dict(displayName="Account verification options", requirement="REQUIRED", level=2, index=1, authenticationFlow=True),
            dict(displayName="Verify Existing Account By Email", providerId="idp-email-verification", requirement="ALTERNATIVE", level=3, index=0, authenticationFlow=False),
            dict(displayName="Verify Existing Account by Re-authentication", requirement="ALTERNATIVE", level=3, index=1, authenticationFlow=True),
            dict(displayName="Username Password Form", providerId="idp-username-password-form", requirement="REQUIRED", level=4, index=0, authenticationFlow=False),
            dict(displayName="First broker login - Conditional 2FA", requirement="CONDITIONAL", level=4, index=1, authenticationFlow=True),
            dict(displayName="Condition - User Configured", providerId="conditional-user-configured", requirement="REQUIRED", level=5, index=0, authenticationFlow=False),
            dict(displayName="OTP Form", providerId="auth-otp-form", requirement="ALTERNATIVE", level=5, index=1, authenticationFlow=False),
        ],
    }


class GoogleReadinessTest(unittest.TestCase):
    def setUp(self):
        self.stage, self.prod = snapshot(True), snapshot(False)

    def test_prepared_environment_specific_clients_and_safe_matching_flow(self):
        self.assertTrue(validate_google_pair(self.stage, self.prod))

    def test_shared_google_client_rejected(self):
        self.prod["provider"]["config"]["clientId"] = self.stage["provider"]["config"]["clientId"]
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)

    def test_production_enabled_or_trust_email_rejected(self):
        for key in ("enabled", "trustEmail", "storeToken"):
            candidate = deepcopy(self.prod)
            candidate["provider"][key] = True
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_google_pair(self.stage, candidate)

    def test_wrong_redirect_and_flow_divergence_rejected(self):
        self.prod["client"]["redirectUris"] = ["https://app.jausi.at/*"]
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)
        self.prod = snapshot(False)
        self.prod["flow"][4]["requirement"] = "DISABLED"
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)

    def test_both_flows_with_disabled_confirmation_still_rejected(self):
        for item in (self.stage, self.prod):
            item["flow"][4]["requirement"] = "DISABLED"
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)

    def test_both_flows_auto_link_rejected_even_if_equal(self):
        for item in (self.stage, self.prod):
            item["flow"].append(dict(displayName="Automatically Set Existing User",
                                     providerId="idp-auto-link", requirement="REQUIRED",
                                     level=0,index=3,authenticationFlow=False))
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)

    def test_keycloak_omits_authentication_flow_on_leaf_executions(self):
        for item in (self.stage, self.prod):
            for row in item["flow"]:
                if row["authenticationFlow"] is False:
                    del row["authenticationFlow"]
            item["flow"][-1]["index"] = 2
            item["flow"].insert(-1, dict(displayName="Condition - credential",
                                        providerId="conditional-credential",
                                        requirement="REQUIRED", level=5, index=1))
            item["flow"].extend([
                dict(displayName="WebAuthn Authenticator", providerId="webauthn-authenticator",
                     requirement="DISABLED", level=5, index=3),
                dict(displayName="Recovery Authentication Code Form", providerId="auth-recovery-authn-code-form",
                     requirement="DISABLED", level=5, index=4),
                dict(displayName="First Broker Login - Conditional Organization", authenticationFlow=True,
                     requirement="CONDITIONAL", level=0, index=2),
                dict(displayName="Condition - user configured", providerId="conditional-user-configured",
                     requirement="REQUIRED", level=1, index=0),
                dict(displayName="Organization Member Onboard", providerId="idp-add-organization-member",
                     requirement="REQUIRED", level=1, index=1),
            ])
        self.assertTrue(validate_google_pair(self.stage, self.prod))

    def test_omitted_flag_on_subflow_rejected(self):
        for item in (self.stage, self.prod):
            del item["flow"][1]["authenticationFlow"]
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)

    def test_omitted_flag_with_flow_id_rejected(self):
        for item in (self.stage, self.prod):
            del item["flow"][0]["authenticationFlow"]
            item["flow"][0]["flowId"] = "unexpected"
        with self.assertRaises(ValueError):
            validate_google_pair(self.stage, self.prod)

    def test_explicit_malformed_flag_rejected(self):
        for value in (None, 0, "false"):
            stage = deepcopy(self.stage)
            stage["flow"][0]["authenticationFlow"] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_google_pair(stage, self.prod)

    def test_missing_flag_does_not_allow_unknown_or_disabled_authenticator(self):
        for key, value in (("providerId", "idp-auto-link"), ("requirement", "DISABLED")):
            stage, prod = deepcopy(self.stage), deepcopy(self.prod)
            for item in (stage, prod):
                del item["flow"][4]["authenticationFlow"]
                item["flow"][4][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_google_pair(stage, prod)


if __name__ == "__main__":
    unittest.main()
