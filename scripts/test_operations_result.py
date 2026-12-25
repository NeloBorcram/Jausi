"""Runner-side publication boundary from ADR-0024; no SSH or GitHub calls."""
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import unittest

PATH = Path(__file__).with_name("operations_result.py")
SPEC = importlib.util.spec_from_file_location("operations_result", PATH)
result = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(result)
REVISION = "a" * 40
DIGEST = "b" * 64
MARKER = "PRIVATE_RESPONSE_MARKER"
COUNTERS = (
    "invalid_client", "invalid_grant", "identity_provider_login_failure",
    "identity_provider_error", "email_exists", "federated_identity_account_exists",
    "mail_connect_failure", "network_timeout", "ssl_failure", "error_lines", "warning_lines",
)


def status():
    return {"production_revision": REVISION, "production_sha256": DIGEST,
            "staging_revision": None, "staging_sha256": None}


def diagnostics():
    return {"window_minutes": 60, "tail_limit": 500, "counts": {
        name: dict.fromkeys(COUNTERS, 0) for name in (
            "jausi-staging-identity-staging-keycloak-1", "jausi-staging-staging-app-1")}}


def backup():
    return {"staging_app_backup": "verified", "staging_identity_backup": "verified"}


class PublicationBoundaryTest(unittest.TestCase):
    def test_exact_valid_results_are_returned_as_fresh_objects(self):
        for action, payload in (("status", status()), ("diagnostics", diagnostics()),
                                ("backup-staging", backup())):
            with self.subTest(action=action):
                original = copy.deepcopy(payload)
                validated = result.validate_result(action, payload)
                self.assertEqual(validated, original)
                self.assertIsNot(validated, payload)
                self.assertEqual(payload, original)

    def test_status_accepts_verified_candidate_or_legacy_production(self):
        payload = status()
        payload.update(staging_revision=REVISION, staging_sha256=DIGEST)
        self.assertEqual(result.validate_result("status", payload), payload)
        payload["production_revision"] = "legacy"
        self.assertEqual(result.validate_result("status", payload), payload)

    def test_extra_missing_or_non_object_responses_are_rejected(self):
        for action, factory in (("status", status), ("diagnostics", diagnostics),
                                ("backup-staging", backup)):
            extra = factory()
            extra["raw_log"] = MARKER
            missing = factory()
            missing.pop(next(iter(missing)))
            for payload in (extra, missing, [], None, MARKER, 1, True):
                with self.subTest(action=action, payload=payload), self.assertRaises(ValueError):
                    result.validate_result(action, payload)

    def test_status_rejects_malformed_metadata_and_unpaired_candidate(self):
        invalid = {
            "production_revision": (None, True, 123, "main", "A" * 40, "a" * 39, REVISION + "\n"),
            "production_sha256": (None, True, "b" * 63, "B" * 64, DIGEST + "\n"),
            "staging_revision": (REVISION, "legacy", True, "A" * 40),
            "staging_sha256": (DIGEST, True, "B" * 64),
        }
        for field, values in invalid.items():
            for value in values:
                payload = status()
                payload[field] = value
                with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                    result.validate_result("status", payload)

    def test_diagnostics_rejects_wrong_windows_or_container_shapes(self):
        for field, values in {"window_minutes": (True, 59, "60"),
                              "tail_limit": (True, 501, "500")}.items():
            for value in values:
                payload = diagnostics()
                payload[field] = value
                with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                    result.validate_result("diagnostics", payload)
        for counts in ([], {}, {"unknown-container": dict.fromkeys(COUNTERS, 0)}):
            payload = diagnostics()
            payload["counts"] = counts
            with self.subTest(counts=counts), self.assertRaises(ValueError):
                result.validate_result("diagnostics", payload)

    def test_diagnostics_rejects_extra_missing_and_invalid_counters(self):
        container = "jausi-staging-staging-app-1"
        for value in (True, False, -1, 1001, 1.5, "1", None, MARKER):
            payload = diagnostics()
            payload["counts"][container]["invalid_client"] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                result.validate_result("diagnostics", payload)
        for mutation in ("extra", "missing"):
            payload = diagnostics()
            counters = payload["counts"][container]
            if mutation == "extra":
                counters["raw_log"] = MARKER
            else:
                counters.pop("invalid_client")
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                result.validate_result("diagnostics", payload)
        payload = diagnostics()
        payload["counts"][container]["invalid_client"] = 1000
        self.assertEqual(result.validate_result("diagnostics", payload), payload)

    def test_backups_require_both_verified_markers(self):
        for key in backup():
            for value in (None, True, "failed", "", MARKER):
                payload = backup()
                payload[key] = value
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    result.validate_result("backup-staging", payload)

    def test_unknown_actions_cannot_publish(self):
        for action in ("deploy-staging", "production", "", MARKER):
            with self.subTest(action=action), self.assertRaises(ValueError):
                result.validate_result(action, status())


class CliPublicationTest(unittest.TestCase):
    def invoke(self, action, payload):
        return subprocess.run([sys.executable, "-I", str(PATH), action], input=payload,
                              capture_output=True, timeout=5)

    def test_valid_json_cli_output(self):
        for action, payload in (("status", status()), ("diagnostics", diagnostics()),
                                ("backup-staging", backup())):
            response = self.invoke(action, json.dumps(payload).encode())
            self.assertEqual(response.returncode, 0, response.stderr)
            self.assertEqual(json.loads(response.stdout), payload)
            self.assertEqual(response.stderr, b"")

    def test_invalid_cli_payloads_are_never_echoed(self):
        extra = status()
        extra["raw_log"] = MARKER
        duplicate = json.dumps(status())[:-1] + ', "production_revision": "' + MARKER + '"}'
        for payload in (MARKER.encode(), json.dumps(extra).encode(), duplicate.encode(),
                        b"\xff" + MARKER.encode(), b"[" * 2000 + MARKER.encode(),
                        b" " * 70000 + json.dumps(status()).encode()):
            with self.subTest(size=len(payload)):
                response = self.invoke("status", payload)
                self.assertNotEqual(response.returncode, 0)
                self.assertEqual(response.stdout, b"")
                self.assertTrue(response.stderr)
                self.assertNotIn(MARKER.encode(), response.stderr)
                self.assertNotIn(b"Traceback", response.stderr)

    def test_invalid_action_is_not_echoed(self):
        response = self.invoke(MARKER, json.dumps(status()).encode())
        self.assertNotEqual(response.returncode, 0)
        self.assertEqual(response.stdout, b"")
        self.assertNotIn(MARKER.encode(), response.stderr)


if __name__ == "__main__":
    unittest.main()
