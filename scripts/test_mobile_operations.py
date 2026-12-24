"""Contract tests for the root-owned, fixed staging operations boundary."""
import importlib.util
import io
from pathlib import Path
import subprocess
import unittest
from unittest.mock import Mock

PATH = Path(__file__).resolve().parents[1] / "infra/netcup/operations.py"
SPEC = importlib.util.spec_from_file_location("operations", PATH)
ops = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ops)
SHA = "a" * 40
DIGEST = "b" * 64


class MobileOperationsTest(unittest.TestCase):
    def test_only_exact_commands(self):
        for name in (b"status", b"diagnostics", b"backup-staging"):
            self.assertEqual(ops.request(io.BytesIO(name + b"\n")), name.decode())
        for value in (b"", b"status", b"status\r\n", b"status extra\n", b"status; id\n",
                      b"promote\n", b"rollback\n", b"backup-production\n", b"x" * 100):
            with self.subTest(value=value), self.assertRaises(ValueError):
                ops.request(io.BytesIO(value))

    def test_status_accepts_only_verified_release_protocol(self):
        run = Mock(return_value=f"Production: {SHA} {DIGEST}\nStaging: no verified candidate\n")
        result = ops.status(run)
        self.assertEqual(result["production_revision"], SHA)
        self.assertIsNone(result["staging_revision"])
        run.assert_called_once_with(["/usr/local/sbin/jausi-release", "production"], input_text="status\n")
        for bad in ("", "arbitrary shell output", f"Production: {SHA} {DIGEST}\nStaging: bad\n",
                    f"Production: {SHA} {DIGEST}\nStaging: no verified candidate\nextra"):
            run.return_value = bad
            with self.assertRaises(ValueError):
                ops.status(run)

    def test_staging_backup_targets_only_staging_and_keeps_raw_output_private(self):
        run = Mock(return_value="secret marker")
        result = ops.execute("backup-staging", run)
        self.assertEqual(result, {"staging_app_backup": "verified", "staging_identity_backup": "verified"})
        self.assertEqual(run.call_args_list[0].args[0], [
            "/usr/bin/flock", "-w", "180", "/run/lock/jausi-release.lock", "/usr/bin/env",
            "JAUSI_DIRECTORY=/opt/jausi-staging", "/usr/local/sbin/jausi-backup"])
        self.assertEqual(run.call_args_list[1].args[0][-2:], ["/usr/local/lib/jausi-operations/backup.py", "staging"])

    def test_diagnostics_never_return_raw_output(self):
        run = Mock(return_value='{"counts": {"unexpected": "secret"}}')
        with self.assertRaises(ValueError):
            ops.execute("diagnostics", run)

    def test_staging_backup_stops_on_failure(self):
        run = Mock(side_effect=subprocess.CalledProcessError(1, ["backup"]))
        with self.assertRaises(subprocess.CalledProcessError):
            ops.execute("backup-staging", run)
        run.assert_called_once()

    def test_unknown_operation_cannot_execute(self):
        run = Mock()
        with self.assertRaises(ValueError):
            ops.execute("production", run)
        run.assert_not_called()

class InstallerAndWorkflowTest(unittest.TestCase):
    def test_public_key_rejects_authorized_keys_options_and_extra_keys(self):
        import base64
        import tempfile
        spec = importlib.util.spec_from_file_location("installer", PATH.with_name("install-operations.py"))
        installer = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(installer)
        key = "ssh-ed25519 " + base64.b64encode(b"\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20" + b"a" * 32).decode()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "key.pub"
            for content in (key + "\n" + key, 'command="sh" ' + key, "ssh-ed25519 AAAA"):
                path.write_text(content)
                with self.assertRaises(ValueError):
                    installer.public_key(path)
            path.write_text(key + " test-key\n")
            self.assertEqual(installer.public_key(path), key)

    def test_workflow_uses_restricted_environment_and_original_ci(self):
        import yaml
        workflow = yaml.load((PATH.parents[2] / ".github/workflows/operations.yml").read_text(), Loader=yaml.BaseLoader)
        self.assertEqual(workflow["on"]["workflow_dispatch"]["inputs"]["operation"]["options"],
                         ["status", "diagnostics", "backup-staging", "deploy-staging"])
        self.assertEqual(workflow["permissions"], {})
        self.assertEqual(workflow["jobs"]["remote"]["environment"], "netcup-operations")
        self.assertEqual(workflow["jobs"]["remote"]["needs"], "authorize")
        source = str(workflow)
        for required in ("JAUSI_OPERATIONS_ENABLED", "TRIGGERING_ACTOR", "StrictHostKeyChecking=yes",
                         "app-ci.yml/dispatches", "return_run_details", "Staging public acceptance"):
            self.assertIn(required, source)
        self.assertNotIn("netcup-production", source)
        self.assertNotIn("NETCUP_SSH_KEY", source)


if __name__ == "__main__":
    unittest.main()
