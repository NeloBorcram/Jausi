"""Independent Compose edge plan tests."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "infra/identity"))
from app_identity_edge_plan import validate_app_edge


class AppIdentityEdgeTest(unittest.TestCase):
    def setUp(self):
        self.before = {
            "name": "jausi-netcup",
            "services": {
                "app": {"image": "example-app", "networks": {"frontend": None, "database": None}},
                "postgres": {"image": "example-db", "networks": {"database": None}},
                "caddy": {"image": "example-proxy", "networks": {
                    "frontend": None, "staging-edge": None, "production-identity-edge": None}},
            },
            "networks": {
                "frontend": {"name": "jausi-netcup_frontend"},
                "database": {"internal": True},
                "staging-edge": {"external": True, "name": "jausi-staging-edge"},
                "production-identity-edge": {"external": True, "name": "jausi-production-edge", "ipam": {}},
            },
        }
        self.after = deepcopy(self.before)
        self.after["services"]["app"]["networks"]["production-identity-edge"] = None

    def test_exact_application_attachment_allowed(self):
        validate_app_edge(self.before, self.after, "production")
        self.after["services"]["app"]["networks"]["production-identity-edge"] = {}
        validate_app_edge(self.before, self.after, "production")

    def test_other_changes_rejected(self):
        for service in ("app", "postgres", "caddy"):
            candidate = deepcopy(self.after)
            candidate["services"][service]["image"] = "unexpected"
            with self.subTest(service=service), self.assertRaises(ValueError):
                validate_app_edge(self.before, candidate, "production")

    def test_database_never_joins_identity_edge(self):
        self.after["services"]["postgres"]["networks"]["production-identity-edge"] = None
        with self.assertRaises(ValueError):
            validate_app_edge(self.before, self.after, "production")

    def test_mismatch_and_wrong_network_rejected(self):
        with self.assertRaises(ValueError):
            validate_app_edge(self.before, self.after, "unknown")
        self.before["networks"]["production-identity-edge"]["name"] = "wrong"
        self.after["networks"]["production-identity-edge"]["name"] = "wrong"
        with self.assertRaises(ValueError):
            validate_app_edge(self.before, self.after, "production")

    def test_staging_already_has_edge_no_changes_allowed(self):
        stage = {"name": "jausi-staging",
                 "services": {"staging-app": {"networks": {"edge": None, "database": None}},
                              "postgres": {"networks": {"database": None}}},
                 "networks": {"edge": {"name": "jausi-staging-edge", "external": True},
                              "database": {"internal": True}}}
        validate_app_edge(stage, deepcopy(stage), "staging")
        changed = deepcopy(stage)
        changed["services"]["postgres"]["networks"]["edge"] = None
        with self.assertRaises(ValueError):
            validate_app_edge(stage, changed, "staging")


if __name__ == "__main__":
    unittest.main()
