"""Contract tests for read-only staging role readiness, independent of Docker and Keycloak."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "jausi-staging-identity"
CLIENT_ID = "22222222-2222-4222-8222-222222222222"
CLIENT = {
    "id": CLIENT_ID,
    "clientId": "jausi",
    "enabled": True,
    "protocol": "openid-connect",
    "publicClient": False,
    "standardFlowEnabled": True,
    "directAccessGrantsEnabled": False,
    "implicitFlowEnabled": False,
    "serviceAccountsEnabled": False,
}
NAMES = ("USER", "OWNER", "ADMIN", "MODERATOR", "DEV")
MAPPER_NAME = "jausi-id-token-client-roles"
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
DEFAULT_ID = "44444444-4444-4444-8444-444444444444"
OPTIONAL_ID = "66666666-6666-4666-8666-666666666666"
ROLES = f"clients/{CLIENT_ID}/roles"
DIRECT = f"clients/{CLIENT_ID}/protocol-mappers/models"
SCOPES = (f"client-scopes/{DEFAULT_ID}/protocol-mappers/models",
          f"client-scopes/{OPTIONAL_ID}/protocol-mappers/models")


def role(name, **changes):
    return dict({
        "name": name, "id": f"33333333-3333-4333-8333-{NAMES.index(name) + 1:012d}",
        "clientRole": True, "containerId": CLIENT_ID, "composite": False,
    }, **changes)


def mapper(**changes):
    return dict({
        "id": "55555555-5555-4555-8555-555555555555",
        "name": MAPPER_NAME, "protocol": "openid-connect",
        "protocolMapper": "oidc-usermodel-client-role-mapper", "config": CONFIG.copy(),
    }, **changes)


class StagingRoleReadinessTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "role_readiness", ROOT / "infra/identity/check-staging-app-roles.py")
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.realm = {"realm": "jausi", "verifyEmail": True}
        self.clients = [CLIENT.copy()]
        self.roles = [role(name) for name in NAMES]
        self.direct = [mapper()]
        self.inherited = {path: [] for path in SCOPES}
        self.read = Mock(side_effect=self.read_state)

    def read_state(self, path="", *args):
        if not path:
            return self.realm
        if path == "clients":
            self.assertIn("clientId=jausi", args)
            self.assertIn("max=2", args)
            return self.clients
        if path == ROLES:
            self.assertIn("max=1000", args)
            return self.roles
        if path == DIRECT:
            return self.direct
        if path == f"clients/{CLIENT_ID}/default-client-scopes":
            return [{"id": DEFAULT_ID}]
        if path == f"clients/{CLIENT_ID}/optional-client-scopes":
            return [{"id": OPTIONAL_ID}]
        if path in self.inherited:
            return self.inherited[path]
        self.fail(f"Unexpected read outside realm, client roles and mappers: {path}")

    def verify(self, project=PROJECT):
        return self.module.verify_roles(project, self.read)

    def rejects(self, project=PROJECT):
        with self.assertRaises(RuntimeError):
            self.verify(project)

    def test_complete_roles_and_exact_mapper_pass(self):
        self.verify()
        paths = {operation.args[0] if operation.args else "" for operation in self.read.call_args_list}
        self.assertIn("", paths)
        self.assertIn("clients", paths)
        self.assertIn(ROLES, paths)
        self.assertIn(DIRECT, paths)
        self.assertTrue(set(SCOPES).issubset(paths))

    def test_nonstaging_project_is_denied_before_reads(self):
        for project in ("jausi-production-identity", "", None):
            with self.subTest(project=project):
                self.rejects(project)
        self.read.assert_not_called()

    def test_invalid_or_unverified_realm_is_denied(self):
        for realm in ({"realm": "master", "verifyEmail": True},
                      {"realm": "jausi", "verifyEmail": False},
                      {"realm": "jausi", "verifyEmail": "true"}, {}):
            with self.subTest(realm=realm):
                self.realm = realm
                self.rejects()

    def test_client_is_exactly_one_enrolled_confidential_oidc_client(self):
        for clients in ([], [CLIENT, CLIENT],
                        [dict(CLIENT, id="bad")], [dict(CLIENT, clientId="other")]):
            with self.subTest(clients=clients):
                self.clients = clients
                self.rejects()

    def test_client_flags_fail_closed(self):
        for field in ("enabled", "publicClient", "standardFlowEnabled",
                      "directAccessGrantsEnabled", "implicitFlowEnabled", "serviceAccountsEnabled"):
            with self.subTest(field=field):
                self.clients = [dict(CLIENT, **{field: not CLIENT[field]})]
                self.rejects()
                self.clients = [{key: value for key, value in CLIENT.items() if key != field}]
                self.rejects()
        self.clients = [dict(CLIENT, protocol="saml")]
        self.rejects()

    def test_every_role_must_exist(self):
        for name in NAMES:
            with self.subTest(name=name):
                self.roles = [role(n) for n in NAMES if n != name]
                self.rejects()

    def test_malformed_or_ambiguous_role_is_denied(self):
        for invalid in (role("OWNER", composite=True), role("OWNER", clientRole=False),
                        role("OWNER", id="bad"), role("OWNER", containerId="other"),
                        role("OWNER", id=role("ADMIN")["id"])):
            with self.subTest(invalid=invalid):
                self.roles = [role(n) for n in NAMES if n != "OWNER"] + [invalid]
                self.rejects()
        self.roles = [role(n) for n in NAMES] + [role("OWNER")]
        self.rejects()

    def test_absent_mapper_is_denied_not_created(self):
        self.direct = []
        self.rejects()

    def test_mapper_must_only_expose_roles_in_id_token(self):
        for config in (dict(CONFIG, **{"id.token.claim": "false"}),
                       dict(CONFIG, **{"access.token.claim": "true"}),
                       dict(CONFIG, **{"claim.name": "resource_access.other.roles"})):
            with self.subTest(config=config):
                self.direct = [mapper(config=config)]
                self.rejects()

    def test_conflicting_inherited_claim_is_denied(self):
        for path in SCOPES:
            with self.subTest(path=path):
                self.inherited = {p: [] for p in SCOPES}
                self.inherited[path] = [mapper(
                    name="conflicting mapper",
                    config={"claim.name": "resource_access", "id.token.claim": "true"},
                )]
                self.rejects()

    def test_no_success_when_read_source_is_unavailable(self):
        self.read.side_effect = RuntimeError("unavailable")
        self.rejects()


if __name__ == "__main__":
    unittest.main()
