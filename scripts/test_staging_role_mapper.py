"""Contract tests for the staging-only Jausi ID-token role mapper.

Private Keycloak requests are mocked; no real user, credentials, or environment
are touched. The mapper must never broaden access-token or UserInfo claims.
"""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "jausi-staging-identity"
CLIENT_ID = "22222222-2222-4222-8222-222222222222"
CLIENT = {"id": CLIENT_ID, "clientId": "jausi"}
DIRECT = f"clients/{CLIENT_ID}/protocol-mappers/models"
DEFAULT_ID = "33333333-3333-4333-8333-333333333333"
OPTIONAL_ID = "44444444-4444-4444-8444-444444444444"
NAME = "jausi-id-token-client-roles"
CLAIM = "resource_access.jausi.roles"
CONFIG = {
    "usermodel.clientRoleMapping.clientId": "jausi",
    "claim.name": CLAIM,
    "multivalued": "true",
    "jsonType.label": "String",
    "id.token.claim": "true",
    "access.token.claim": "false",
    "userinfo.token.claim": "false",
    "introspection.token.claim": "false",
}


def exact_mapper(**changes):
    value = {
        "id": "55555555-5555-4555-8555-555555555555",
        "name": NAME,
        "protocol": "openid-connect",
        "protocolMapper": "oidc-usermodel-client-role-mapper",
        "config": CONFIG.copy(),
    }
    value.update(changes)
    return value


def old_roles_mapper(**config_changes):
    config = {
        "claim.name": "resource_access.${client_id}.roles",
        "id.token.claim": "false",
        "access.token.claim": "true",
    }
    config.update(config_changes)
    return {
        "id": "66666666-6666-4666-8666-666666666666",
        "name": "client roles",
        "protocol": "openid-connect",
        "protocolMapper": "oidc-usermodel-client-role-mapper",
        "config": config,
    }


class StagingRoleMapperTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "staging_role_mapper", ROOT / "infra/identity/prepare-staging-role-mapper.py")
        self.prepare = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.prepare)
        self.clients = [CLIENT.copy()]
        self.direct = []
        self.default = [{"id": DEFAULT_ID, "name": "roles"}]
        self.optional = [{"id": OPTIONAL_ID, "name": "additional"}]
        self.scope_mappers = {DEFAULT_ID: [old_roles_mapper()], OPTIONAL_ID: []}
        self.read = Mock(side_effect=self.read_state)
        self.write = Mock(side_effect=self.create_mapper)

    def read_state(self, resource, *args):
        if resource == "clients":
            self.assertIn("clientId=jausi", args)
            return self.clients
        if resource == DIRECT:
            return self.direct
        if resource == f"clients/{CLIENT_ID}/default-client-scopes":
            return self.default
        if resource == f"clients/{CLIENT_ID}/optional-client-scopes":
            return self.optional
        for scope_id, mappers in self.scope_mappers.items():
            if resource == f"client-scopes/{scope_id}/protocol-mappers/models":
                return mappers
        self.fail(f"Unexpected read outside Jausi client mapper scope: {resource}")

    def create_mapper(self, resource, representation):
        self.assertEqual(resource, DIRECT)
        self.assertIsInstance(representation, dict)
        self.assertNotIn("id", representation)
        self.assertEqual(representation.get("name"), NAME)
        self.assertEqual(representation.get("protocol"), "openid-connect")
        self.assertEqual(representation.get("protocolMapper"),
                         "oidc-usermodel-client-role-mapper")
        self.assertIsInstance(representation.get("config"), dict)
        for key, expected in CONFIG.items():
            self.assertEqual(representation["config"].get(key), expected, key)
        self.direct = [*self.direct, exact_mapper()]

    def run_prepare(self, project=PROJECT):
        return self.prepare.prepare_mapper(project, self.read, self.write)

    def assert_rejected(self):
        with self.assertRaises(RuntimeError):
            self.run_prepare()
        self.write.assert_not_called()

    def test_creates_dedicated_mapper_and_preserves_access_only_defaults(self):
        before = old_roles_mapper()
        self.run_prepare()
        self.write.assert_called_once()
        self.assertEqual(self.direct, [exact_mapper()])
        self.assertEqual(self.scope_mappers[DEFAULT_ID], [before])
        read_paths = [operation.args[0] for operation in self.read.call_args_list]
        self.assertIn(f"clients/{CLIENT_ID}/default-client-scopes", read_paths)
        self.assertIn(f"clients/{CLIENT_ID}/optional-client-scopes", read_paths)
        self.assertIn(f"client-scopes/{DEFAULT_ID}/protocol-mappers/models", read_paths)
        self.assertIn(f"client-scopes/{OPTIONAL_ID}/protocol-mappers/models", read_paths)
        self.assertGreaterEqual(read_paths.count(DIRECT), 2)

    def test_exact_existing_direct_mapper_is_idempotent(self):
        self.direct = [exact_mapper()]
        self.run_prepare()
        self.write.assert_not_called()
        self.assertEqual(self.direct, [exact_mapper()])

    def test_builtin_access_only_mapper_without_id_token_flag(self):
        builtin = old_roles_mapper()
        del builtin["config"]["id.token.claim"]
        self.scope_mappers[DEFAULT_ID] = [builtin]
        self.assertTrue(self.run_prepare())
        self.write.assert_called_once()
        self.assertNotIn("id.token.claim", builtin["config"])

    def test_missing_id_token_flag_on_unknown_overlapping_mapper_is_rejected(self):
        unexpected = old_roles_mapper()
        del unexpected["config"]["id.token.claim"]
        unexpected["protocolMapper"] = "oidc-hardcoded-claim-mapper"
        self.scope_mappers[DEFAULT_ID] = [unexpected]
        self.assert_rejected()

    def test_malformed_id_token_flag_is_not_treated_as_missing(self):
        self.scope_mappers[DEFAULT_ID] = [old_roles_mapper(**{"id.token.claim": None})]
        self.assert_rejected()

    def test_other_projects_cannot_read_or_write(self):
        for project in ("jausi-production-identity", "", "unexpected"):
            with self.subTest(project=project):
                with self.assertRaises(RuntimeError):
                    self.run_prepare(project)
        self.read.assert_not_called()
        self.write.assert_not_called()

    def test_wrong_ambiguous_or_malformed_client_does_not_create(self):
        for clients in ([], [CLIENT, CLIENT],
                        [dict(CLIENT, clientId="realm-management")],
                        [dict(CLIENT, id="bad-id")]):
            with self.subTest(clients=clients):
                self.clients = clients
                self.assert_rejected()

    def test_overlapping_direct_id_token_claim_is_rejected(self):
        for claim in ("resource_access", "resource_access.jausi",
                      CLAIM, "resource_access.${client_id}.roles"):
            with self.subTest(claim=claim):
                self.direct = [old_roles_mapper(**{"claim.name": claim,
                                                   "id.token.claim": "true"})]
                self.assert_rejected()

    def test_conflict_in_default_or_optional_scope_is_rejected(self):
        for scope in (DEFAULT_ID, OPTIONAL_ID):
            with self.subTest(scope=scope):
                self.scope_mappers = {DEFAULT_ID: [], OPTIONAL_ID: []}
                self.scope_mappers[scope] = [
                    old_roles_mapper(**{"id.token.claim": "true"})]
                self.assert_rejected()

    def test_static_id_token_claim_cannot_override_role_claim(self):
        static = {
            "id": "77777777-7777-4777-8777-777777777777",
            "name": "hardcoded misleading role",
            "protocol": "openid-connect",
            "protocolMapper": "oidc-hardcoded-claim-mapper",
            "config": {
                "claim.name": CLAIM,
                "claim.value": "OWNER",
                "id.token.claim": "true",
            },
        }
        self.scope_mappers[OPTIONAL_ID] = [static]
        self.assert_rejected()

    def test_inherited_exact_mapper_is_not_the_dedicated_direct_mapper(self):
        self.scope_mappers[DEFAULT_ID] = [exact_mapper()]
        self.assert_rejected()

    def test_named_mapper_wrong_config_is_rejected_not_overwritten(self):
        for change in (
                {"claim.name": "different_claim"},
                {"id.token.claim": "false"},
                {"access.token.claim": "true"},
                {"userinfo.token.claim": "true"},
                {"introspection.token.claim": "true"},
                {"usermodel.clientRoleMapping.clientId": "other"},
                {"multivalued": "false"},
                {"jsonType.label": "long"}):
            with self.subTest(change=change):
                self.direct = [exact_mapper(config=dict(CONFIG, **change))]
                self.assert_rejected()
        self.direct = [exact_mapper(protocolMapper="oidc-hardcoded-claim-mapper")]
        self.assert_rejected()

    def test_duplicate_direct_dedicated_mappers_are_rejected(self):
        self.direct = [exact_mapper(), exact_mapper(
                       id="88888888-8888-4888-8888-888888888888")]
        self.assert_rejected()

    def test_exact_direct_mapper_with_an_overlapping_scope_is_rejected(self):
        self.direct = [exact_mapper()]
        self.scope_mappers[OPTIONAL_ID] = [
            old_roles_mapper(**{"id.token.claim": "true"})]
        self.assert_rejected()

    def test_creation_must_be_confirmed_and_cannot_report_success_if_absent(self):
        self.write.side_effect = lambda resource, representation: None
        with self.assertRaises(RuntimeError):
            self.run_prepare()
        self.write.assert_called_once()

    def test_created_wrong_mapper_cannot_report_success(self):
        def unsafe_create(resource, representation):
            self.direct = [exact_mapper(config=dict(CONFIG, **{
                "access.token.claim": "true"}))]

        self.write.side_effect = unsafe_create
        with self.assertRaises(RuntimeError):
            self.run_prepare()
        self.write.assert_called_once()


if __name__ == "__main__":
    unittest.main()
