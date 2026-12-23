"""Acceptance tests for preparing independent Jausi app client roles in staging.

The mocked transport records only client-role reads and creates. No account data,
network, Docker, credentials, or live administration is involved.
"""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "jausi-staging-identity"
CLIENT_ID = "22222222-2222-4222-8222-222222222222"
CLIENT = {"id": CLIENT_ID, "clientId": "jausi"}
RESOURCE = f"clients/{CLIENT_ID}/roles"
NAMES = ("USER", "OWNER", "ADMIN", "MODERATOR", "DEV")


def role(name, **changes):
    result = {
        "id": f"33333333-3333-4333-8333-{NAMES.index(name) + 1:012d}",
        "name": name,
        "clientRole": True,
        "containerId": CLIENT_ID,
        "composite": False,
    }
    result.update(changes)
    return result


class StagingAppRolesTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "staging_app_roles", ROOT / "infra/identity/prepare-staging-app-roles.py")
        self.prepare = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.prepare)
        self.clients = [CLIENT.copy()]
        self.roles = []
        self.read = Mock(side_effect=self.read_state)
        self.write = Mock(side_effect=self.create_role)

    def read_state(self, resource, *args):
        if resource == "clients":
            self.assertIn("clientId=jausi", args)
            return [client.copy() for client in self.clients]
        if resource == RESOURCE:
            search = next((arg.split("=", 1)[1] for arg in args
                           if isinstance(arg, str) and arg.startswith("search=")), None)
            return [entry.copy() for entry in self.roles
                    if search is None or search.lower() in entry["name"].lower()]
        if resource.startswith(RESOURCE + "/"):
            name = resource.removeprefix(RESOURCE + "/")
            candidates = [entry.copy() for entry in self.roles if entry["name"] == name]
            if len(candidates) != 1:
                raise RuntimeError("Missing or ambiguous mock role")
            return candidates[0]
        self.fail(f"Unexpected read outside Jausi client roles: {resource}")

    def create_role(self, resource, representation):
        self.assertEqual(resource, RESOURCE)
        self.assertIsInstance(representation, dict)
        name = representation.get("name")
        self.assertIn(name, NAMES)
        self.assertNotIn(name, {entry["name"] for entry in self.roles})
        self.assertFalse(representation.get("composite", False))
        self.assertTrue(representation.get("clientRole", True))
        self.assertEqual(representation.get("containerId", CLIENT_ID), CLIENT_ID)
        self.assertNotIn("id", representation)
        self.assertNotIn("composites", representation)
        self.roles.append(role(name))

    def run_prepare(self, project=PROJECT):
        return self.prepare.prepare_roles(project, self.read, self.write)

    def test_creates_only_the_five_independent_app_roles(self):
        self.assertEqual(set(self.run_prepare()), set(NAMES))
        self.assertEqual(self.write.call_count, len(NAMES))
        self.assertEqual(set(entry["name"] for entry in self.roles), set(NAMES))
        self.assertTrue(all(entry["clientRole"] and not entry["composite"]
                            and entry["containerId"] == CLIENT_ID for entry in self.roles))

    def test_preserves_safe_existing_roles_and_creates_only_missing(self):
        self.roles = [role("USER"), role("OWNER")]
        unknown = dict(role("DEV"), name="EXISTING_CUSTOM")
        self.roles.append(unknown.copy())
        before = [entry.copy() for entry in self.roles]
        self.assertEqual(set(self.run_prepare()), {"ADMIN", "MODERATOR", "DEV"})
        self.assertEqual(self.write.call_count, 3)
        for entry in before:
            self.assertIn(entry, self.roles)
        self.assertTrue(all(op.args[0] == RESOURCE for op in self.write.call_args_list))

    def test_idempotent_when_all_known_roles_already_exist(self):
        self.roles = [role(name) for name in NAMES]
        before = [entry.copy() for entry in self.roles]
        self.assertEqual(list(self.run_prepare()), [])
        self.write.assert_not_called()
        self.assertEqual(self.roles, before)

    def test_production_and_other_projects_cannot_read_or_write(self):
        for project in ("jausi-production-identity", "", "unexpected"):
            with self.subTest(project=project):
                with self.assertRaises(RuntimeError):
                    self.run_prepare(project)
        self.read.assert_not_called()
        self.write.assert_not_called()

    def test_missing_ambiguous_or_wrong_client_is_rejected(self):
        for clients in ([], [CLIENT, CLIENT],
                        [dict(CLIENT, clientId="realm-management")],
                        [dict(CLIENT, id="not-a-uuid")]):
            with self.subTest(clients=clients):
                self.clients = clients
                with self.assertRaises(RuntimeError):
                    self.run_prepare()
        self.write.assert_not_called()

    def test_unsafe_existing_role_blocks_all_creates_even_when_others_missing(self):
        for unsafe in (role("DEV", composite=True), role("DEV", clientRole=False),
                       role("DEV", containerId="other-client"),
                       role("DEV", id="not-a-uuid")):
            with self.subTest(unsafe=unsafe):
                self.roles = [unsafe]
                with self.assertRaises(RuntimeError):
                    self.run_prepare()
        self.write.assert_not_called()

    def test_ambiguous_existing_known_role_blocks_all_creates(self):
        self.roles = [role("OWNER"), role("OWNER",
                      id="99999999-9999-4999-8999-999999999999")]
        with self.assertRaises(RuntimeError):
            self.run_prepare()
        self.write.assert_not_called()

    def test_created_role_must_be_confirmed_before_success(self):
        self.write.side_effect = lambda resource, representation: None
        with self.assertRaises(RuntimeError):
            self.run_prepare()
        self.assertGreater(self.write.call_count, 0)
        self.assertEqual(self.roles, [])

    def test_created_composite_or_wrong_client_role_cannot_report_success(self):
        def unsafe_create(resource, representation):
            self.roles.append(role(representation["name"], composite=True))

        self.write.side_effect = unsafe_create
        with self.assertRaises(RuntimeError):
            self.run_prepare()
        self.assertGreater(self.write.call_count, 0)


if __name__ == "__main__":
    unittest.main()
