"""Acceptance tests for a private staging-only Jausi client-role grant.

No network, Docker, credentials, or live user data. Implementation pending.
"""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
ACCOUNT = {"id": "11111111-1111-4111-8111-111111111111",
           "email": "owner@example.test", "emailVerified": True, "enabled": True}
CLIENT = {"id": "22222222-2222-4222-8222-222222222222", "clientId": "jausi"}
OWNER = {"id": "33333333-3333-4333-8333-333333333333", "name": "OWNER",
         "clientRole": True, "containerId": CLIENT["id"], "composite": False}


class StagingRoleGrantTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "staging_app_role", ROOT / "infra/identity/grant-staging-app-role.py")
        self.grant = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.grant)
        self.read = Mock()
        self.write = Mock()

    def run_grant(self, *, project="jausi-staging-identity", accounts=None,
                  clients=None, roles=None, existing=None):
        accounts = [ACCOUNT] if accounts is None else accounts
        clients = [CLIENT] if clients is None else clients
        roles = [OWNER] if roles is None else roles
        existing = [] if existing is None else existing
        # Domain operation accepts an already authenticated private transport;
        # the executable must separately check root, terminal and release lock.
        self.read.side_effect = [accounts, clients, roles, existing, [OWNER]]
        return self.grant.grant_role(project, ACCOUNT["email"], "OWNER",
                                     self.read, self.write)

    def test_exact_verified_staging_user_gets_only_app_owner(self):
        self.run_grant()
        self.write.assert_called_once_with(
            f'users/{ACCOUNT["id"]}/role-mappings/clients/{CLIENT["id"]}', [OWNER])

    def test_production_project_never_touched(self):
        with self.assertRaises(RuntimeError):
            self.run_grant(project="jausi-production-identity")
        self.read.assert_not_called()
        self.write.assert_not_called()

    def test_no_account_or_ambiguous_account_is_fail_closed(self):
        for accounts in ([], [ACCOUNT, dict(ACCOUNT, id="another")]):
            with self.subTest(accounts=len(accounts)):
                with self.assertRaises(RuntimeError):
                    self.run_grant(accounts=accounts)
        self.write.assert_not_called()

    def test_unverified_disabled_or_nonmatching_account_is_rejected(self):
        for account in (dict(ACCOUNT, emailVerified=False), dict(ACCOUNT, enabled=False),
                        dict(ACCOUNT, email="other@example.test")):
            with self.subTest(account=account):
                with self.assertRaises(RuntimeError):
                    self.run_grant(accounts=[account])
        self.write.assert_not_called()

    def test_wrong_client_is_rejected(self):
        with self.assertRaises(RuntimeError):
            self.run_grant(clients=[dict(CLIENT, clientId="realm-management")])
        self.write.assert_not_called()

    def test_realm_composite_and_wrong_client_roles_are_rejected(self):
        for role in (dict(OWNER, clientRole=False), dict(OWNER, composite=True),
                     dict(OWNER, containerId="other-client")):
            with self.subTest(role=role):
                with self.assertRaises(RuntimeError):
                    self.run_grant(roles=[role])
        self.write.assert_not_called()

    def test_missing_role_does_not_create_one(self):
        with self.assertRaises(RuntimeError):
            self.run_grant(roles=[])
        self.write.assert_not_called()

    def test_other_role_is_not_granted(self):
        with self.assertRaises(RuntimeError):
            self.grant.grant_role("jausi-staging-identity", ACCOUNT["email"],
                                  "ADMIN", self.read, self.write)
        self.read.assert_not_called()
        self.write.assert_not_called()

    def test_unconfirmed_write_cannot_report_success(self):
        self.read.side_effect = [[ACCOUNT], [CLIENT], [OWNER], [], []]
        with self.assertRaises(RuntimeError):
            self.grant.grant_role("jausi-staging-identity", ACCOUNT["email"],
                                  "OWNER", self.read, self.write)
        self.write.assert_called_once()

    def test_lost_existing_mapping_cannot_report_success(self):
        existing = dict(OWNER, id="44444444-4444-4444-8444-444444444444", name="USER")
        self.read.side_effect = [[ACCOUNT], [CLIENT], [OWNER], [existing], [OWNER]]
        with self.assertRaises(RuntimeError):
            self.grant.grant_role("jausi-staging-identity", ACCOUNT["email"],
                                  "OWNER", self.read, self.write)
        self.write.assert_called_once()

    def test_already_assigned_role_is_idempotent(self):
        self.run_grant(existing=[OWNER])
        self.write.assert_not_called()


if __name__ == "__main__":
    unittest.main()
