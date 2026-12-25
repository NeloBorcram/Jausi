"""A staging audit must reject production targets and publish no environment values."""
import importlib.util
import json
from pathlib import Path
import unittest


PATH = Path(__file__).with_name("staging_runtime_readiness.py")


class StagingRuntimeReadinessTest(unittest.TestCase):
    def setUp(self):
        self.assertTrue(PATH.is_file(), "The read-only staging runtime audit is missing")
        spec = importlib.util.spec_from_file_location("runtime_readiness", PATH)
        self.audit = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.audit)
        self.settings = dict(self.audit.SETTINGS)
        self.settings.update({"JAUSI_IDENTITY_APPLICATION_CLIENT_UUID": "12345678-1234-1234-1234-123456789abc",
                              "JAUSI_IDENTITY_SESSION_CLIENT_ID": "staging-session-reader"})
        for index, key in enumerate(self.audit.SECRETS):
            self.settings[key] = f"private-test-value-{index}"

    def container(self, identity=False):
        return {"Config": {"Labels": {
                    "com.docker.compose.project": "jausi-staging-identity" if identity else "jausi-staging",
                    "com.docker.compose.service": "staging-keycloak" if identity else "staging-app"},
                    "Env": ["KC_HOSTNAME=https://auth-staging.jausi.at",
                            "KC_DB_URL=jdbc:postgresql://identity-db:5432/identity"] if identity else
                           [key + "=" + value for key, value in self.settings.items()]},
                "State": {"Running": True}, "HostConfig": {"PortBindings": {}},
                "NetworkSettings": {"Networks": {"jausi-staging-edge": {},
                    ("jausi-staging-identity_identity-database" if identity else "jausi-staging_database"): {}}}}

    def evaluate(self, app=None, identity=None):
        return self.audit.evaluate(app or self.container(), identity or self.container(True))

    def test_complete_runtime_has_only_passed_checks(self):
        self.assertTrue(all(row["passed"] for row in self.evaluate()))

    def test_production_issuer_boundary_or_unknown_flags_are_rejected(self):
        for key, value in (("OIDC_ISSUER_URI", "https://auth.jausi.at/realms/jausi"),
                           ("JAUSI_DEPLOYMENT_ENVIRONMENT", "PRODUCTION"),
                           ("JAUSI_ADMIN_ACTIONS_PROTECTED_STAGING", "false"),
                           ("JAUSI_IDENTITY_STRICT_SESSION_VALIDATION", "false"),
                           ("JAUSI_ADMIN_ROLES_ENABLED", "not-a-boolean")):
            before = self.settings[key]
            self.settings[key] = value
            with self.subTest(key=key):
                self.assertFalse(all(row["passed"] for row in self.evaluate()))
            self.settings[key] = before

    def test_absent_reused_or_malformed_service_credentials_are_rejected(self):
        for value in ("", self.settings["OIDC_CLIENT_SECRET"], "invalid\nsecret"):
            self.settings["JAUSI_ADMIN_ROLES_CLIENT_SECRET"] = value
            self.assertFalse(all(row["passed"] for row in self.evaluate()))

    def test_wrong_project_exposed_port_or_cross_environment_network_is_rejected(self):
        for change in (lambda app: app["Config"]["Labels"].update({"com.docker.compose.project": "jausi-netcup"}),
                       lambda app: app["HostConfig"].update(PortBindings={"8080/tcp": [{}]}),
                       lambda app: app["NetworkSettings"]["Networks"].update({"jausi-production-edge": {}}),
                       lambda app: app["State"].update(Running=False)):
            app = self.container()
            change(app)
            self.assertFalse(all(row["passed"] for row in self.evaluate(app=app)))

    def test_report_contains_names_and_booleans_but_never_values_or_identifiers(self):
        secret = "private-test-value-do-not-publish"
        self.settings["JAUSI_ADMIN_ACTIONS_ENVIRONMENT"] = secret
        encoded = json.dumps(self.evaluate())
        for value in (secret, *[self.settings[key] for key in self.audit.SECRETS],
                      self.settings["JAUSI_IDENTITY_APPLICATION_CLIENT_UUID"]):
            self.assertNotIn(value, encoded)
        for row in self.evaluate():
            self.assertEqual(set(row), {"name", "passed"})
            self.assertIs(type(row["passed"]), bool)

    def test_duplicate_env_keys_are_not_accepted_as_configuration(self):
        app = self.container()
        app["Config"]["Env"].append("OIDC_CLIENT_SECRET=another-private-test-value")
        with self.assertRaises(ValueError):
            self.evaluate(app=app)

    def test_identity_hostname_cannot_point_to_production(self):
        identity = self.container(True)
        identity["Config"]["Env"][0] = "KC_HOSTNAME=https://auth.jausi.at"
        self.assertFalse(all(row["passed"] for row in self.evaluate(identity=identity)))


if __name__ == "__main__":
    unittest.main()
