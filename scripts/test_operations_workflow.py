"""Exercise the runner publication step with a local SSH stub, never a server."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]
REVISION = "a" * 40
MARKER = "PRIVATE_RESPONSE_MARKER"


def status():
    return {"production_revision": REVISION, "production_sha256": "b" * 64,
            "staging_revision": None, "staging_sha256": None}


@unittest.skipUnless(shutil.which("bash") and shutil.which("jq"), "Requires Bash and jq")
class WorkflowPublicationTest(unittest.TestCase):
    def invoke(self, action, payload, remote_stderr="", remote_exit=0):
        workflow = yaml.load((ROOT / ".github/workflows/operations.yml").read_text(),
                             Loader=yaml.BaseLoader)
        script = next(step["run"] for step in workflow["jobs"]["remote"]["steps"]
                      if step.get("id") == "operation")
        with tempfile.TemporaryDirectory() as directory:
            temporary = Path(directory)
            ssh = temporary / "ssh"
            ssh.write_text(f"#!{sys.executable}\nimport os, sys\nsys.stdin.read()\n"
                           "print(os.environ['OPERATIONS_TEST_RESPONSE'])\n"
                           "sys.stderr.write(os.environ['OPERATIONS_TEST_STDERR'])\n"
                           "sys.exit(int(os.environ['OPERATIONS_TEST_EXIT']))\n")
            ssh.chmod(0o700)
            summary = temporary / "summary"
            output = temporary / "output"
            env = {**os.environ, "PATH": f"{temporary}{os.pathsep}{os.environ['PATH']}",
                   "OPERATION": action, "HOST": "fixture.invalid", "KNOWN_HOSTS": "fixture",
                   "SSH_KEY": "fixture-only-key", "OPERATIONS_TEST_RESPONSE": json.dumps(payload),
                   "OPERATIONS_TEST_STDERR": remote_stderr, "OPERATIONS_TEST_EXIT": str(remote_exit),
                   "GITHUB_STEP_SUMMARY": str(summary), "GITHUB_OUTPUT": str(output),
                   "GITHUB_WORKSPACE": str(ROOT)}
            response = subprocess.run(["bash", "--noprofile", "--norc", "-c", script],
                                      cwd=ROOT, env=env, capture_output=True, text=True, timeout=10)
            return (response, summary.read_text() if summary.exists() else "",
                    output.read_text() if output.exists() else "")

    def test_valid_status_exposes_only_verified_metadata(self):
        response, summary, output = self.invoke("status", status())
        self.assertEqual(response.returncode, 0, response.stderr)
        self.assertIn(REVISION, summary)
        self.assertEqual(output, f"baseline={REVISION}\n")

    def test_valid_backup_is_published_without_archive_contents(self):
        response, summary, output = self.invoke("backup-staging", {
            "staging_app_backup": "verified", "staging_identity_backup": "verified"})
        self.assertEqual(response.returncode, 0, response.stderr)
        self.assertIn('"staging_identity_backup": "verified"', summary)
        self.assertEqual(output, "")

    def test_deploy_request_reads_status_and_exports_verified_baseline(self):
        response, summary, output = self.invoke("deploy-staging", status())
        self.assertEqual(response.returncode, 0, response.stderr)
        self.assertIn("VPS operation: status", summary)
        self.assertEqual(output, f"baseline={REVISION}\n")

    def test_legacy_baseline_cannot_start_a_staging_release(self):
        payload = status()
        payload["production_revision"] = "legacy"
        response, summary, output = self.invoke("deploy-staging", payload)
        self.assertNotEqual(response.returncode, 0)
        self.assertEqual(summary, "")
        self.assertEqual(output, "")

    def test_unexpected_status_data_never_reaches_public_output(self):
        payload = status()
        payload["raw_log"] = MARKER
        response, summary, output = self.invoke("status", payload)
        self.assertNotEqual(response.returncode, 0)
        self.assertNotIn(MARKER, summary + output + response.stdout + response.stderr)
        self.assertEqual(output, "")

    def test_unexpected_diagnostics_data_never_reaches_public_output(self):
        response, summary, output = self.invoke("diagnostics", {"counts": MARKER})
        self.assertNotEqual(response.returncode, 0)
        self.assertNotIn(MARKER, summary + output + response.stdout + response.stderr)
        self.assertEqual(output, "")

    def test_successful_ssh_stderr_is_never_public(self):
        response, summary, output = self.invoke("status", status(), remote_stderr=MARKER)
        self.assertEqual(response.returncode, 0)
        self.assertNotIn(MARKER, summary + output + response.stdout + response.stderr)

    def test_failed_ssh_stderr_is_never_public(self):
        response, summary, output = self.invoke("status", status(), remote_stderr=MARKER, remote_exit=1)
        self.assertNotEqual(response.returncode, 0)
        self.assertNotIn(MARKER, summary + output + response.stdout + response.stderr)
        self.assertEqual(summary, "")
        self.assertEqual(output, "")


if __name__ == "__main__":
    unittest.main()
