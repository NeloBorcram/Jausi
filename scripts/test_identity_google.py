"""Broker configuration safety tests; no Docker, credentials or live realm."""
import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
CLIENT = "test-staging.apps.googleusercontent.com"
SECRET = "dummy-test-google-secret-not-live"


class GoogleSafetyTest(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "google", ROOT / "infra/identity/configure-staging-google.py")
        self.google = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.google)
        self.current = None
        self.operations = []

    def read(self, resource, *unused):
        if resource == "realms/jausi":
            return {"realm": "jausi", "verifyEmail": True}
        if resource == self.google.INSTANCES:
            return [self.current] if self.current else []
        if resource == "authentication/flows":
            return [{"alias": "first broker login", "builtIn": True}]
        if resource == self.google.PROVIDER:
            return self.current
        self.fail(f"Unexpected resource {resource}")

    def write(self, action, resource, data):
        self.current = json.loads(json.dumps(data))
        self.operations.append((action, resource, self.current))

    def run_main(self, project="jausi-staging-identity"):
        g = self.google
        with patch.object(g.os, "geteuid", return_value=0), patch.object(
            g.sys.stdin, "isatty", return_value=True
        ), patch("builtins.open"), patch.object(g.fcntl, "flock"), patch.object(
            g.subprocess, "check_output", return_value=project
        ), patch("builtins.input", return_value=CLIENT), patch.object(
            g.getpass, "getpass", return_value=SECRET
        ), patch.object(g, "read", side_effect=self.read), patch.object(
            g, "write", side_effect=self.write
        ):
            g.main()

    def test_create_disabled_then_enable_only_with_safe_broker_settings(self):
        self.run_main()
        self.assertEqual(["create", "update"], [op[0] for op in self.operations])
        self.assertFalse(self.operations[0][2]["enabled"])
        self.assertTrue(self.operations[1][2]["enabled"])
        for _, _, broker in self.operations:
            self.assertFalse(broker["trustEmail"])
            self.assertFalse(broker["storeToken"])
            self.assertEqual("first broker login", broker["firstBrokerLoginFlowAlias"])
            self.assertEqual("openid profile email", broker["config"]["defaultScope"])

    def test_existing_provider_never_overwritten(self):
        self.current = {"alias": "google", "enabled": True}
        with self.assertRaises(RuntimeError):
            self.run_main()
        self.assertEqual([], self.operations)

    def test_cannot_mutate_another_compose_project(self):
        with self.assertRaises(RuntimeError):
            self.run_main(project="jausi-production-identity")
        self.assertEqual([], self.operations)

    def test_failed_live_verification_leaves_provider_disabled(self):
        original = self.google.verify

        def fail_enabled(enabled, client):
            if enabled:
                raise RuntimeError("unexpected broker state")
            original(enabled, client)

        with patch.object(self.google, "verify", side_effect=fail_enabled):
            with self.assertRaises(RuntimeError):
                self.run_main()
        self.assertEqual(["create", "update", "update"], [op[0] for op in self.operations])
        self.assertFalse(self.current["enabled"])

    def test_credential_write_uses_stdin_only(self):
        with patch.object(self.google.subprocess, "run") as run:
            self.google.write("create", self.google.INSTANCES, {"clientSecret": SECRET})
        args, kwargs = run.call_args
        self.assertNotIn(SECRET, " ".join(args[0]))
        self.assertEqual(SECRET, json.loads(kwargs["input"])["clientSecret"])
        self.assertTrue(kwargs["check"])
        self.assertEqual(self.google.subprocess.DEVNULL, kwargs["stdout"])
        self.assertEqual(self.google.subprocess.DEVNULL, kwargs["stderr"])


if __name__ == "__main__":
    unittest.main()
