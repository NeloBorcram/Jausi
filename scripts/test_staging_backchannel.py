"""Contract tests for the staging-only Keycloak backchannel operator helper."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock
from copy import deepcopy


spec = importlib.util.spec_from_file_location(
    "staging_backchannel",
    Path(__file__).resolve().parents[1] / "infra/identity/prepare-staging-backchannel.py",
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

PROJECT = "jausi-staging-identity"
UUID = "12345678-9abc-4def-8123-456789abcdef"
URL = "http://staging-app:8080/api/auth/backchannel-logout"
REALM = {"realm": "jausi", "verifyEmail": True}
CLIENT = {
    "id": UUID,
    "clientId": "jausi",
    "protocol": "openid-connect",
    "enabled": True,
    "publicClient": False,
    "standardFlowEnabled": True,
    "implicitFlowEnabled": False,
    "directAccessGrantsEnabled": False,
    "frontchannelLogout": False,
    "redirectUris": ["https://app-staging.jausi.at/login/oauth2/code/keycloak"],
    "attributes": {"pkce.code.challenge.method": "S256", "custom.key": "unchanged"},
}
ENV = {
    "SPRING_PROFILES_ACTIVE": "identity",
    "OIDC_ISSUER_URI": "https://auth-staging.jausi.at/realms/jausi",
    "OIDC_CLIENT_ID": "jausi",
    "JAUSI_IDENTITY_LIVE_SESSION_SOURCE_ENABLED": "true",
    "JAUSI_IDENTITY_STRICT_SESSION_VALIDATION": "true",
    "JAUSI_IDENTITY_BACKCHANNEL_LOGOUT_ENABLED": "true",
    "JAUSI_IDENTITY_APPLICATION_CLIENT_UUID": UUID,
}


def new_client():
    return deepcopy(CLIENT)


class FakeApi:
    def __init__(self):
        self.client = new_client()
        self.writes = []
        self.multiple = False
        self.ignore_write = False
        self.realm = deepcopy(REALM)

    def read(self, resource="", *args):
        if resource == "":
            return deepcopy(self.realm)
        if resource == "clients":
            return [{"id": UUID, "clientId": "jausi"}] * (2 if self.multiple else 1)
        if resource == "clients/" + UUID:
            return deepcopy(self.client)
        raise AssertionError("Unexpected resource")

    def write(self, resource, body):
        self.writes.append((resource, deepcopy(body)))
        if not self.ignore_write:
            self.client.update(body)


class PrepareBindingTest(unittest.TestCase):
    def setUp(self):
        self.api = FakeApi()

    def prepare(self, **kwargs):
        return module.prepare_binding(PROJECT, self.api.read, self.api.write, **kwargs)

    def test_check_only_reports_absent_without_write(self):
        self.assertEqual(self.prepare(apply=False), "missing")
        self.assertEqual(self.api.writes, [])

    def test_exact_binding_keeps_all_unrelated_attributes_and_never_touches_secret(self):
        self.api.client["secret"] = "masked-value-must-not-be-sent"
        self.assertEqual(self.prepare(apply=True), "configured")
        self.assertEqual(self.api.writes, [
            ("clients/" + UUID, {
                "attributes": {
                    **CLIENT["attributes"],
                    "backchannel.logout.url": URL,
                    "backchannel.logout.session.required": "true",
                }
            })
        ])

    def test_existing_exact_binding_idempotent(self):
        self.api.client["attributes"].update({
            "backchannel.logout.url": URL,
            "backchannel.logout.session.required": "true",
        })
        self.assertEqual(self.prepare(apply=True), "already-configured")
        self.assertEqual(self.api.writes, [])

    def test_existing_conflict_never_overwritten(self):
        for key, value in [
            ("backchannel.logout.url", "https://example.invalid/not-jausi"),
            ("backchannel.logout.session.required", "false"),
            ("backchannel.logout.revoke.offline.tokens", "true"),
        ]:
            with self.subTest(key=key):
                self.api.client = new_client()
                self.api.client["attributes"].update({"backchannel.logout.url": URL, key: value})
                with self.assertRaises(RuntimeError):
                    self.prepare(apply=True)
                self.assertEqual(self.api.writes, [])

    def test_unexpected_identity_never_written(self):
        for key, value in [
            ("frontchannelLogout", True),
            ("clientId", "other"),
            ("protocol", "saml"),
            ("redirectUris", ["https://app.jausi.at/login"]),
            ("adminUrl", "https://example.invalid/admin"),
            ("publicClient", True),
            ("directAccessGrantsEnabled", True),
        ]:
            with self.subTest(key=key):
                self.api.client = new_client()
                self.api.client[key] = value
                with self.assertRaises(RuntimeError):
                    self.prepare(apply=True)
                self.assertEqual(self.api.writes, [])

    def test_wrong_project_rejects_without_reading(self):
        read = Mock()
        with self.assertRaises(RuntimeError):
            module.prepare_binding("jausi-netcup", read, self.api.write, apply=True)
        read.assert_not_called()
        self.assertEqual(self.api.writes, [])

    def test_ambiguous_client_and_wrong_realm_rejected(self):
        self.api.multiple = True
        with self.assertRaises(RuntimeError):
            self.prepare(apply=True)
        self.api.multiple = False
        self.api.realm["realm"] = "master"
        with self.assertRaises(RuntimeError):
            self.prepare(apply=True)
        self.assertEqual(self.api.writes, [])

    def test_unconfirmed_write_never_reported_as_success(self):
        self.api.ignore_write = True
        with self.assertRaises(RuntimeError):
            self.prepare(apply=True)
        self.assertEqual(len(self.api.writes), 1)


class RuntimeChecksTest(unittest.TestCase):
    def test_runtime_requires_every_staging_setting(self):
        module.validate_app_environment(ENV, UUID)
        for key, value in ENV.items():
            with self.subTest(key=key):
                for invalid in [None, "production" if value != "production" else "false"]:
                    changed = dict(ENV)
                    if invalid is None:
                        del changed[key]
                    else:
                        changed[key] = invalid
                    with self.assertRaises(RuntimeError):
                        module.validate_app_environment(changed, UUID)

    def test_public_and_private_status_are_distinct(self):
        module.validate_route_statuses([404, 404, 404, 404], 400)
        for public, private in [([404, 401, 404, 404], 400), ([404] * 4, 403),
                                ([404] * 4, 200), ([404] * 3, 400)]:
            with self.subTest(public=public, private=private):
                with self.assertRaises(RuntimeError):
                    module.validate_route_statuses(public, private)


if __name__ == "__main__":
    unittest.main()
