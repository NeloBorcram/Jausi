"""Contract tests for the root-owned, fixed staging operations boundary."""
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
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
        for required in ("NETCUP_OPERATIONS_ENABLED", "TRIGGERING_ACTOR", "StrictHostKeyChecking=yes",
                         "app-ci.yml/dispatches", "return_run_details", "Staging public acceptance"):
            self.assertIn(required, source)
        self.assertNotIn("netcup-production", source)
        self.assertNotIn("NETCUP_SSH_KEY", source)
        self.assertNotIn("vars.JAUSI_OPERATIONS_ENABLED", source)


class WorkflowAuthorizationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import yaml
        workflow = yaml.load((PATH.parents[2] / ".github/workflows/operations.yml").read_text(), Loader=yaml.BaseLoader)
        steps = workflow["jobs"]["authorize"]["steps"]
        cls.script = steps[0]["run"]
        cls.bindings = steps[0]["env"]
        remote_steps = workflow["jobs"]["remote"]["steps"]
        cls.activation = remote_steps[0]
        cls.remote_steps = remote_steps
        cls.bash = shutil.which("bash")
        if cls.bash is None:
            raise RuntimeError("Bash is required to exercise the Operations authorization boundary")

    def authorize(self, **changes):
        # A minimal fixture environment prevents inherited identity or activation values.
        environment = {
            "PATH": os.defpath,
            "LC_ALL": "C",
            "GITHUB_REF": "refs/heads/main",
            "ACTOR": "fixture-owner",
            "TRIGGERING_ACTOR": "fixture-owner",
            "OWNER": "fixture-owner",
            "OPERATION": "status",
        }
        for key, value in changes.items():
            if value is None:
                environment.pop(key, None)
            else:
                environment[key] = value
        return subprocess.run(
            [self.bash, "--noprofile", "--norc", "-c", self.script],
            env=environment, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5,
        )

    def test_request_identity_uses_trusted_github_contexts(self):
        self.assertEqual(self.bindings, {
            "ACTOR": "${{ github.actor }}",
            "TRIGGERING_ACTOR": "${{ github.triggering_actor }}",
            "OWNER": "${{ github.repository_owner }}",
            "OPERATION": "${{ inputs.operation }}",
        })

    def test_owner_can_request_each_documented_action_on_main(self):
        for action in ("status", "diagnostics", "backup-staging", "deploy-staging"):
            with self.subTest(action=action):
                result = self.authorize(OPERATION=action)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def gate(self, enabled):
        env = {"PATH": os.defpath, "LC_ALL": "C"}
        if enabled is not None:
            env["ENABLED"] = enabled
        return subprocess.run(
            [self.bash, "--noprofile", "--norc", "-c", self.activation["run"]],
            env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5,
        )

    def test_activation_is_environment_secret_before_checkout_or_ssh(self):
        self.assertEqual(self.activation["env"], {
            "ENABLED": "${{ secrets.NETCUP_OPERATIONS_ENABLED }}",
        })
        self.assertNotIn("if", self.activation)
        self.assertNotIn("continue-on-error", self.activation)
        self.assertNotIn("uses", self.activation)
        self.assertTrue(any(step.get("uses", "").startswith("actions/checkout@")
                            for step in self.remote_steps[1:]))
        self.assertTrue(any(step.get("id") == "operation" for step in self.remote_steps[1:]))
        self.assertEqual(self.gate("true").returncode, 0)

    def test_disabled_missing_or_nonexact_activation_is_rejected(self):
        for enabled in ("false", "", None, "True", "TRUE", "true ", "true\n"):
            with self.subTest(enabled=enabled):
                result = self.gate(enabled)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_both_original_actor_and_rerun_actor_must_be_owner(self):
        for key in ("ACTOR", "TRIGGERING_ACTOR"):
            for value in ("fixture-collaborator", "", None, "fixture-owner "):
                with self.subTest(key=key, value=value):
                    result = self.authorize(**{key: value})
                    self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_nonmain_branch_tag_and_pull_request_refs_are_rejected(self):
        for ref in ("refs/heads/feature", "refs/tags/main", "refs/pull/505/merge", "main", "", None):
            with self.subTest(ref=ref):
                result = self.authorize(GITHUB_REF=ref)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_unknown_or_nonexact_actions_are_rejected(self):
        for action in ("", None, "promote", "rollback", "backup-production", "unknown",
                       "status; id", "status extra", " status", "status\r\n"):
            with self.subTest(action=action):
                result = self.authorize(OPERATION=action)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)

class RepositoryProtectionTest(unittest.TestCase):
    def test_sensitive_ruleset_cannot_bypass_existing_ci(self):
        root = PATH.parents[2]
        baseline = json.loads((root / ".github/rulesets/main.json").read_text())
        sensitive = json.loads((root / ".github/rulesets/sensitive.json").read_text())
        self.assertEqual(baseline["bypass_actors"], [])
        self.assertTrue(any(rule["type"] == "required_status_checks"
                            for rule in baseline["rules"]))
        self.assertEqual(sensitive["target"], "branch")
        self.assertEqual(sensitive["conditions"], baseline["conditions"])
        self.assertEqual(sensitive["bypass_actors"], [
            {"actor_id": 26030808, "actor_type": "User", "bypass_mode": "pull_request"},
        ])
        self.assertEqual(sensitive["enforcement"], "active")
        self.assertEqual([rule["type"] for rule in sensitive["rules"]], ["pull_request"])
        review = sensitive["rules"][0]["parameters"]
        self.assertTrue(review["require_code_owner_review"])
        self.assertTrue(review["dismiss_stale_reviews_on_push"])
        self.assertEqual(review["required_approving_review_count"], 0)

    def test_codeowners_protects_itself_and_privileged_workflows(self):
        text = (PATH.parents[2] / ".github/CODEOWNERS").read_text()
        entries = dict(line.split() for line in text.splitlines()
                       if line.strip() and not line.startswith("#"))
        self.assertNotIn("*", entries)
        for path in ("/.github/CODEOWNERS", "/.github/workflows/", "/.github/actions/",
                     "/.github/rulesets/", "/infra/netcup/", "/infra/identity/",
                     "/scripts/operations_result.py", "/scripts/staging_auth_diagnostics.py"):
            self.assertEqual(entries[path], "@NeloBorcram")


if __name__ == "__main__":
    unittest.main()
