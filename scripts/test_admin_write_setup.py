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
        self.assertEqual(set(by_name), {"jausi-support-users", "jausi-role-users",
                                        "jausi-writers-view", "jausi-role-mappings"})
        self.assertEqual(set(by_name["jausi-support-users"]["scopes"]), {"manage"})
        self.assertEqual(set(by_name["jausi-role-users"]["scopes"]), {"map-roles"})
        self.assertEqual(set(by_name["jausi-writers-view"]["scopes"]), {"view"})
        self.assertEqual(by_name["jausi-writers-view"]["policies"], ["jausi-writers-view-service-policy"])
        user_policies = {data["name"]: data["users"] for endpoint, data in specs if endpoint == "policy/user"}
        self.assertEqual(set(user_policies["jausi-writers-view-service-policy"]), {support, writer})
        self.assertEqual(set(by_name["jausi-role-mappings"]["scopes"]), {"map-role"})
        self.assertEqual(set(by_name["jausi-role-mappings"]["resources"]), set(roles.values()))
        self.assertEqual(by_name["jausi-role-users"]["policies"], ["jausi-role-service-policy"])
        self.assertEqual(by_name["jausi-role-mappings"]["policies"], ["jausi-role-service-policy"])
        self.assertEqual(by_name["jausi-support-users"]["policies"], ["jausi-support-service-policy"])
        with self.assertRaises(ValueError):
            setup.policy_specs(support, writer, {**roles, "USER": SUBJECT})
        with self.assertRaises(ValueError):
            setup.policy_specs(support, writer, {"ADMIN": roles["ADMIN"]})

    def test_fgap_view_has_no_conflicting_permission_and_mutation_stays_separate(self):
        support = "11111111-1111-1111-1111-111111111111"
        writer = "22222222-2222-2222-2222-222222222222"
        roles = {role: f"33333333-3333-3333-3333-{i:012d}"
                 for i, role in enumerate(("OWNER", "ADMIN", "MODERATOR", "DEV"), 1)}
        specs = setup.policy_specs(support, writer, roles)
        permissions = [payload for endpoint, payload in specs if endpoint == "permission/scope"]
        users = [p for p in permissions if p["resourceType"] == "Users"]
        by_scope = {scope: [p for p in users if scope in p["scopes"]]
                    for scope in ("view", "manage", "map-roles")}
        self.assertTrue(all(len(matches) == 1 for matches in by_scope.values()))
        policies = {payload["name"]: payload["users"] for endpoint, payload in specs if endpoint == "policy/user"}

        def permits(subject, matching_permissions):
            # Keycloak FGAP v2 requires all matching permissions to grant.
            return bool(matching_permissions) and all(
                all(subject in policies[name] for name in permission["policies"])
                for permission in matching_permissions
            )

        previous_view = [
            {"policies": ["jausi-support-service-policy"]},
            {"policies": ["jausi-role-service-policy"]},
        ]
        for principal in (support, writer):
            self.assertFalse(permits(principal, previous_view))
            self.assertTrue(permits(principal, by_scope["view"]))
        self.assertTrue(permits(support, by_scope["manage"]))
        self.assertFalse(permits(writer, by_scope["manage"]))
        self.assertFalse(permits(support, by_scope["map-roles"]))
        self.assertTrue(permits(writer, by_scope["map-roles"]))
        for scope in by_scope:
            self.assertFalse(permits(SUBJECT, by_scope[scope]))
        role_mappings = [p for p in permissions if p["resourceType"] == "Roles"]
        self.assertEqual(len(role_mappings), 1)
        self.assertTrue(permits(writer, role_mappings))
        self.assertFalse(permits(support, role_mappings))
        self.assertEqual(set(role_mappings[0]["resources"]), set(roles.values()))

    def test_provision_upgrades_existing_permission_names_without_deleting_policies(self):
        support = "11111111-1111-1111-1111-111111111111"
        writer = "22222222-2222-2222-2222-222222222222"
        definitions = {role: {"id": f"33333333-3333-3333-3333-{i:012d}", "name": role}
                       for i, role in enumerate(("OWNER", "ADMIN", "MODERATOR", "DEV", "USER"), 1)}
        expected_specs = setup.policy_specs(support, writer,
                                           {name: definitions[name]["id"] for name in setup.ROLE_NAMES})
        new_names = {"jausi-writers-view-service-policy", "jausi-writers-view"}
        existing = [{"name": data["name"], "type": "user" if endpoint == "policy/user" else "scope",
                     "id": f"44444444-4444-4444-4444-{i:012d}"}
                    for i, (endpoint, data) in enumerate(expected_specs, 1)
                    if data["name"] not in new_names]
        old_ids = {row["name"]: row["id"] for row in existing}
        base = "clients/" + SUBJECT + "/authz/resource-server/"
        updates = {}
        created = {}

        def get(path, *parameters):
            if path == "":
                return {"realm": "jausi", "verifyEmail": True, "adminPermissionsEnabled": True}
            self.assertEqual(path, base + "policy")
            return existing + [{"name": name} for name in created]

        def mutate(method, path, data):
            self.assertEqual(method, "update")
            self.assertTrue(path.endswith("/" + old_ids[data["name"]]))
            self.assertEqual(data["id"], old_ids[data["name"]])
            updates[data["name"]] = data

        def create(path, data):
            self.assertTrue(path.startswith(base))
            created[data["name"]] = data

        with patch.object(setup.ops, "get", side_effect=get), \
                patch.object(setup.ops, "client", return_value=SUBJECT), \
                patch.object(setup.ops, "create", side_effect=create), \
                patch.object(setup, "mutate", side_effect=mutate):
            setup.provision_policies("application-client", support, writer, definitions)
        self.assertEqual(set(updates), set(old_ids))
        self.assertEqual(set(created), new_names)
        self.assertEqual(updates["jausi-support-users"]["scopes"], ["manage"])
        self.assertEqual(updates["jausi-role-users"]["scopes"], ["map-roles"])
        self.assertEqual(created["jausi-writers-view"]["scopes"], ["view"])

    def test_permission_probe_reports_http_status_without_secret_target_or_body(self):
        secret = "synthetic-credential-not-for-output"
        private = b'{"detail":"sensitive-target-response"}'
        with patch.object(setup, "request", return_value=(403, private)), patch.object(setup.ops, "report") as report:
            with self.assertRaises(ValueError) as failure:
                setup.probe_request("support writer view", (200,), "127.0.0.1", "GET", PATH, secret)
            report.assert_called_once_with("Permission probe support writer view: HTTP 403; expected 200")
            self.assertEqual(setup.phase, "temporary account permission probes: support writer view")
            for value in (secret, PATH, private.decode()):
                self.assertNotIn(value, str(failure.exception))
                self.assertNotIn(value, repr(report.call_args))

    def test_writer_view_failure_stops_mutations_and_deletes_fixture(self):
        created = {}

        def create(resource, payload):
            self.assertEqual(resource, "users")
            created.update(payload)

        def get(resource, *parameters):
            if resource == "users":
                return [{"id": SUBJECT, **created}]
            self.assertEqual(resource, "users/" + SUBJECT)
            return {"id": SUBJECT, **created}

        roles = {role: {"id": f"33333333-3333-3333-3333-{i:012d}", "name": role}
                 for i, role in enumerate(("OWNER", "ADMIN", "MODERATOR", "DEV", "USER"), 1)}
        with patch.object(setup.ops, "create", side_effect=create), patch.object(setup.ops, "get", side_effect=get), \
                patch.object(setup.ops, "KC", "fixture-keycloak", create=True), patch.object(setup.ops, "run") as run, \
                patch.object(setup, "request", return_value=(403, b"private")) as request, \
                patch.object(setup.ops, "report") as report:
            with self.assertRaises(ValueError):
                setup.verify_writers("fixture-ip", "app-client", roles, "role-token", "support-token",
                                     "gateway-secret", "gateway-ip")
            request.assert_called_once_with("fixture-ip", "GET", PATH, "role-token", None, None)
            self.assertEqual(setup.phase, "temporary account permission probes: role writer view")
            report.assert_called_once_with("Permission probe role writer view: HTTP 403; expected 200")
            run.assert_called_once_with("docker", "exec", "fixture-keycloak", setup.ops.CLI, "delete",
                                        setup.ops.BASE + "users/" + SUBJECT, "--config", setup.ops.CONFIG)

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
