"""Exercise the hosted support boundary without live identities or credentials."""
import importlib.util
import http.client
from http.server import ThreadingHTTPServer
import threading
from unittest.mock import patch
from pathlib import Path
import sys
import unittest

IDENTITY = Path(__file__).resolve().parents[1] / "infra/identity"
sys.path.insert(0, str(IDENTITY))


def load(name):
    spec = importlib.util.spec_from_file_location(name, IDENTITY / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


proxy = load("admin_support_proxy")
setup = load("admin_write_setup")
SUBJECT = "12345678-1234-1234-1234-123456789abc"
PATH = "/admin/realms/jausi/users/" + SUBJECT


class AdminWriteSetupTest(unittest.TestCase):
    def test_support_gateway_accepts_only_status_and_logout(self):
        for body in (b'{"enabled":true}', b'{"enabled":false}'):
            self.assertEqual(proxy.operation("PUT", PATH, body), (SUBJECT, ""))
        self.assertEqual(proxy.operation("POST", PATH + "/logout", b""), (SUBJECT, "/logout"))
        for method, path, body in (
            ("DELETE", PATH, b""),
            ("PUT", PATH + "/reset-password", b'{"enabled":true}'),
            ("PUT", PATH + "?x=1", b'{"enabled":true}'),
            ("PUT", PATH + "/../someone", b'{"enabled":true}'),
            ("PUT", PATH.replace("jausi", "master"), b'{"enabled":true}'),
            ("POST", "/realms/jausi/protocol/openid-connect/token", b""),
            ("GET", PATH, b""),
            ("POST", PATH + "/logout", b"not-empty"),
            ("PUT", PATH, b'{"enabled":true,"email":"other@example.org"}'),
            ("PUT", PATH, b'{"enabled":true,"enabled":false}'),
            ("PUT", PATH, b'{"enabled":"false"}'),
            ("PUT", PATH.replace(SUBJECT, SUBJECT.upper()), b'{"enabled":false}'),
        ):
            with self.subTest(method=method, path=path, body=body):
                with self.assertRaises(ValueError):
                    proxy.operation(method, path, body)

    def test_http_gateway_denies_untrusted_and_non_support_requests_before_upstream(self):
        gateway = "synthetic-gateway-test-token"
        service = "synthetic-service-test-token"
        handler = proxy.handler_for("staging", gateway, service)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                def request(method, path, body=b"", secret=gateway):
                    conn = http.client.HTTPConnection(*server.server_address, timeout=3)
                    try:
                        headers = {} if secret is None else {"Authorization": "Bearer " + secret}
                        conn.request(method, path, body, headers)
                        response = conn.getresponse()
                        self.assertEqual(response.read(), b"")
                        return response.status
                    finally:
                        conn.close()

                with patch.object(proxy, "support_operation") as upstream:
                    self.assertEqual(request("PUT", PATH, b'{"enabled":true}', None), 401)
                    self.assertEqual(request("PUT", PATH, b'{"enabled":true}', "bad"), 401)
                    self.assertEqual(request("DELETE", PATH), 405)
                    self.assertEqual(request("POST", PATH + "/reset-password"), 400)
                    self.assertEqual(request("PUT", PATH, b'{"email":"x"}'), 400)
                    upstream.assert_not_called()
                    self.assertEqual(request("PUT", PATH, b'{"enabled":true}'), 204)
                    upstream.assert_called_once_with("staging-keycloak", "auth-staging.jausi.at",
                                                     service, "PUT", PATH, b'{"enabled":true}')
                    upstream.side_effect = ValueError("synthetic upstream failure")
                    self.assertEqual(request("POST", PATH + "/logout"), 502)
            finally:
                server.shutdown()
                worker.join(timeout=3)

    def test_service_accounts_and_mismatched_target_excluded(self):
        target = {"id": SUBJECT, "username": "fixture-user", "enabled": True}
        self.assertTrue(proxy.valid_target(target, SUBJECT))
        for fields in (
            {"id": "different"}, {"username": "service-account-jausi"},
            {"serviceAccountClientId": "client"}, {"enabled": "true"}, {"username": ""},
        ):
            with self.subTest(fields=fields):
                self.assertFalse(proxy.valid_target({**target, **fields}, SUBJECT))

    def test_role_writer_specs_do_not_accept_unrelated_role(self):
        support = "11111111-1111-1111-1111-111111111111"
        writer = "22222222-2222-2222-2222-222222222222"
        roles = {role: f"33333333-3333-3333-3333-{i:012d}"
                 for i, role in enumerate(("OWNER", "ADMIN", "MODERATOR", "DEV"), 1)}
        specs = setup.policy_specs(support, writer, roles)
        permissions = [payload for endpoint, payload in specs if endpoint == "permission/scope"]
        self.assertTrue(permissions)
        by_name = {p["name"]: p for p in permissions}
        self.assertEqual(set(by_name), {"jausi-support-users", "jausi-role-users", "jausi-role-mappings"})
        self.assertEqual(set(by_name["jausi-support-users"]["scopes"]), {"view", "manage"})
        self.assertEqual(set(by_name["jausi-role-users"]["scopes"]), {"view", "map-roles"})
        self.assertEqual(set(by_name["jausi-role-mappings"]["scopes"]), {"map-role"})
        self.assertEqual(set(by_name["jausi-role-mappings"]["resources"]), set(roles.values()))
        self.assertEqual(by_name["jausi-role-users"]["policies"], ["jausi-role-service-policy"])
        self.assertEqual(by_name["jausi-role-mappings"]["policies"], ["jausi-role-service-policy"])
        self.assertEqual(by_name["jausi-support-users"]["policies"], ["jausi-support-service-policy"])
        with self.assertRaises(ValueError):
            setup.policy_specs(support, writer, {**roles, "USER": SUBJECT})
        with self.assertRaises(ValueError):
            setup.policy_specs(support, writer, {"ADMIN": roles["ADMIN"]})

    def test_environment_configuration_is_explicit_and_credentials_distinct(self):
        support = "synthetic-support-secret-A"
        writer = "synthetic-role-secret-B"
        for environment in ("staging", "production"):
            settings = setup.settings_for(environment, support, writer)
            self.assertEqual(settings["JAUSI_ADMIN_ACTIONS_ENVIRONMENT"], environment.upper())
            self.assertEqual(settings["JAUSI_ADMIN_DELEGATED_V0_ENABLED"], "true")
            self.assertEqual(settings["JAUSI_ADMIN_ACTIONS_PROTECTED_STAGING"], str(environment == "staging").lower())
            self.assertEqual(settings["JAUSI_ADMIN_ACTIONS_PRODUCTION_APPROVED"], str(environment == "production").lower())
            self.assertEqual(settings["JAUSI_ADMIN_ACTIONS_SUPPORT_CLIENT_SECRET"], support)
            self.assertEqual(settings["JAUSI_ADMIN_ROLES_CLIENT_SECRET"], writer)
        with self.assertRaises(ValueError):
            setup.settings_for("master", support, writer)
        with self.assertRaises(ValueError):
            setup.settings_for("staging", support, support)


if __name__ == "__main__":
    unittest.main()
