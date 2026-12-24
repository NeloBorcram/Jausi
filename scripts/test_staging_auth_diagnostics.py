"""Independent, synthetic diagnostics tests. Never invoke Docker or read live logs."""
import json
import subprocess
import unittest
from unittest.mock import patch

from staging_auth_diagnostics import read_container_logs, summarize

EXPECTED_KEYS = {
    "invalid_client", "invalid_grant", "identity_provider_login_failure",
    "identity_provider_error", "email_exists", "federated_identity_account_exists",
    "mail_connect_failure", "network_timeout", "ssl_failure", "error_lines", "warning_lines",
}


class StagingAuthDiagnosticsTest(unittest.TestCase):
    def assert_safe_summary(self, result):
        self.assertEqual(set(result), EXPECTED_KEYS)
        self.assertTrue(all(type(value) is int and value >= 0 for value in result.values()))

    def test_empty_input_zero_counts(self):
        result = summarize("")
        self.assert_safe_summary(result)
        self.assertTrue(all(value == 0 for value in result.values()))

    def test_fixed_identifiers_and_severity_counts_no_raw_data(self):
        secret_markers = (
            "user-test@example.invalid", "synthetic-supersecret-client-value",
            "synthetic-smtp-key-test", "synthetic-bearer-cookie-123",
            "https://example.invalid/callback?code=private-auth-code",
        )
        lines = [
            '2026-01-02 ERROR [keycloak] invalid_client ' + secret_markers[0],
            '2026-01-02 ERROR [keycloak] invalid_client ' + secret_markers[1],
            '2026-01-02 WARN [keycloak] invalid_grant',
            '2026-01-02 WARN [keycloak] error="identity_provider_login_failure"',
            '2026-01-02 WARN [keycloak] error="identity_provider_error"',
            '2026-01-02 WARN [keycloak] error="email_exists"',
            '2026-01-02 WARN [keycloak] error="federated_identity_account_exists"',
            '2026-01-02 ERROR [keycloak] MailConnectException ' + secret_markers[2],
            '2026-01-02 ERROR [keycloak] Connect timed out',
            '2026-01-02 ERROR [keycloak] SSLHandshakeException',
            '2026-01-02 INFO [keycloak] harmless ' + secret_markers[3],
            '2026-01-02 INFO [keycloak] harmless ' + secret_markers[4],
        ]
        result = summarize("\n".join(lines))
        self.assert_safe_summary(result)
        self.assertEqual(result["invalid_client"], 2)
        for key in EXPECTED_KEYS - {"invalid_client", "error_lines", "warning_lines"}:
            with self.subTest(key=key):
                self.assertEqual(result[key], 1)
        self.assertEqual(result["error_lines"], 5)
        self.assertEqual(result["warning_lines"], 5)
        serialized = json.dumps(result)
        for secret in secret_markers:
            self.assertNotIn(secret, serialized)
        self.assertNotIn("private-auth-code", serialized)

    def test_unrelated_log_content_cannot_become_dynamic_keys(self):
        result = summarize('INFO fake-user@example.invalid secret-token foo=bar\n')
        self.assert_safe_summary(result)
        self.assertTrue(all(value == 0 for value in result.values()))

    def test_unapproved_names_and_minutes_cannot_reach_docker(self):
        cases = [
            ("jausi-netcup-app-1", 15),
            ("jausi-production-identity-production-keycloak-1", 15),
            ("jausi-staging-postgres-1", 15),
            ("--help", 15),
            ("jausi-staging-staging-app-1; echo test", 15),
            ("jausi-staging-staging-app-1", 0),
            ("jausi-staging-staging-app-1", 61),
            ("jausi-staging-identity-staging-keycloak-1", -1),
        ]
        with patch("staging_auth_diagnostics.subprocess.run") as run, \
             patch("staging_auth_diagnostics.subprocess.check_output") as check_output, \
             patch("staging_auth_diagnostics.subprocess.Popen") as popen:
            for container, minutes in cases:
                with self.subTest(container=container, minutes=minutes):
                    with self.assertRaises(ValueError):
                        read_container_logs(container, minutes)
            run.assert_not_called()
            check_output.assert_not_called()
            popen.assert_not_called()

    def test_allowed_staging_sources_and_duration_limits_only(self):
        with patch("staging_auth_diagnostics.subprocess.run") as run:
            for container, label, minutes in [
                ("jausi-staging-staging-app-1", "jausi-staging/staging-app", 1),
                ("jausi-staging-identity-staging-keycloak-1",
                 "jausi-staging-identity/staging-keycloak", 60),
            ]:
                with self.subTest(container=container, minutes=minutes):
                    run.reset_mock()
                    run.side_effect = [
                        subprocess.CompletedProcess(args=[], returncode=0, stdout=label + "\n", stderr=""),
                        subprocess.CompletedProcess(args=[], returncode=0, stdout="sample", stderr=""),
                    ]
                    read_container_logs(container, minutes)
                    self.assertEqual(run.call_count, 2)
                    inspect, logging = run.call_args_list
                    invocation = inspect.args[0]
                    self.assertEqual(invocation[:2], ["docker", "inspect"])
                    self.assertIn(container, invocation)
                    self.assertIn("com.docker.compose.project", " ".join(invocation))
                    self.assertIn("com.docker.compose.service", " ".join(invocation))
                    invocation = logging.args[0]
                    self.assertIsInstance(invocation, (list, tuple))
                    self.assertEqual(invocation[:2], ["docker", "logs"])
                    self.assertIn(container, invocation)
                    self.assertIn("--since", invocation)
                    self.assertIn(f"{minutes}m", invocation)
                    self.assertIn("--tail", invocation)
                    self.assertLessEqual(int(invocation[invocation.index("--tail") + 1]), 500)
                    for call in (inspect, logging):
                        self.assertFalse(call.kwargs.get("shell", False))
                        self.assertGreater(call.kwargs.get("timeout", 0), 0)

    def test_mismatched_labels_prevent_log_access(self):
        with patch("staging_auth_diagnostics.subprocess.run") as run:
            run.return_value = subprocess.CompletedProcess(
                args=[], returncode=0, stdout="jausi-netcup/app synthetic-sensitive-test", stderr=""
            )
            with self.assertRaises(RuntimeError) as raised:
                read_container_logs("jausi-staging-staging-app-1", 15)
            run.assert_called_once()
            self.assertEqual(run.call_args.args[0][:2], ["docker", "inspect"])
            self.assertNotIn("synthetic-sensitive-test", str(raised.exception))

    def test_error_field_is_not_an_error_level_and_warning_field_not_a_warning_level(self):
        result = summarize('2026-01-02 INFO [keycloak] error="invalid_client" warning="sample"')
        self.assert_safe_summary(result)
        self.assertEqual(result["invalid_client"], 1)
        self.assertEqual(result["error_lines"], 0)
        self.assertEqual(result["warning_lines"], 0)

    def test_process_failure_details_redacted(self):
        with patch("staging_auth_diagnostics.subprocess.run") as run:
            run.side_effect = subprocess.CalledProcessError(
                1, ["docker", "inspect"], output="sensitive-output", stderr="sensitive-stderr"
            )
            with self.assertRaises(RuntimeError) as raised:
                read_container_logs("jausi-staging-staging-app-1", 15)
            self.assertNotIn("sensitive-", str(raised.exception))
            run.assert_called_once()


if __name__ == "__main__":
    unittest.main()
