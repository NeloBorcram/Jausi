"""Production promotion requires one owner decision and exact, fresh release evidence."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml

from scripts.identity_release import build
from scripts.readiness_evidence import REQUIRED


ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/netcup-deploy.yml").read_text())
STEPS = WORKFLOW["jobs"]["deploy"]["steps"]
REVISION = "a" * 40
BASELINE = "b" * 40


class OwnerReadinessGateTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / "scripts").symlink_to(ROOT / "scripts", target_is_directory=True)
        source = self.root / "assets/infra/identity/theme/theme.properties"
        source.parent.mkdir(parents=True)
        source.write_text("parent=keycloak\n")
        self.identity = build(self.root / "assets", self.root / "identity-release", REVISION,
                              ["infra/identity/theme/theme.properties"])
        self.release = {"revision": REVISION, "compatibility_base": BASELINE,
                        "sha256": hashlib.sha256(b"tested application").hexdigest(),
                        "identity_assets_sha256": self.identity["sha256"], "run_id": "42"}
        self.write_release()
        self.report = {"schema_version": 1, "revision": REVISION,
                       "production_revision": BASELINE, "app_sha256": self.release["sha256"],
                       "identity_assets_sha256": self.identity["sha256"],
                       "checks": {key: {"passed": True, "revision": REVISION,
                                         "recorded_at": datetime.now(timezone.utc).isoformat(),
                                         "evidence_url": "https://github.com/NeloBorcram/Jausi/actions/runs/42"}
                                  for key in REQUIRED}}

    def write_release(self):
        (self.root / "release-manifest.json").write_text(json.dumps(self.release))

    def step(self, step_id):
        found = [step for step in STEPS if step.get("id") == step_id]
        self.assertEqual(len(found), 1, f"Missing production safety step: {step_id}")
        return found[0]

    def invoke(self, step_id, **extra):
        script = self.step(step_id)["run"]
        env = dict(os.environ, GITHUB_REF="refs/heads/main", ACTOR="repository-owner",
                   TRIGGERING_ACTOR="repository-owner", OWNER="repository-owner",
                   OWNER_APPROVED="true", REVISION=REVISION, RUN_ID="42",
                   EVIDENCE_JSON=json.dumps(self.report), RUNNER_TEMP=str(self.root),
                   GITHUB_STEP_SUMMARY=str(self.root / "summary"))
        env.update(extra)
        return subprocess.run(["bash", "-c", script], cwd=self.root, env=env,
                              capture_output=True, text=True, timeout=15)

    def test_owner_can_confirm_alone_without_another_reviewer(self):
        result = self.invoke("owner-approval")
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)

    def test_wrong_actor_rerunner_branch_or_missing_confirmation_is_rejected(self):
        for extra in ({"ACTOR": "teammate"}, {"TRIGGERING_ACTOR": "teammate"},
                      {"GITHUB_REF": "refs/heads/feature"}, {"OWNER_APPROVED": "false"},
                      {"OWNER_APPROVED": ""}, {"ACTOR": "", "TRIGGERING_ACTOR": "", "OWNER": ""}):
            with self.subTest(extra=extra):
                self.assertNotEqual(self.invoke("owner-approval", **extra).returncode, 0)

    def test_confirmation_is_opt_in_and_gates_only_promotion(self):
        inputs = WORKFLOW[True]["workflow_dispatch"]["inputs"]
        self.assertEqual(inputs["owner_approved"]["type"], "boolean")
        self.assertIs(inputs["owner_approved"]["default"], False)
        for step_id in ("owner-approval", "readiness"):
            self.assertEqual(self.step(step_id)["if"], "inputs.action == 'promote'")

    def test_actual_evidence_and_identity_checks_finish_before_remote_request(self):
        owner = STEPS.index(self.step("owner-approval"))
        gate = STEPS.index(self.step("readiness"))
        manifest = STEPS.index(self.step("manifest"))
        remote = next(i for i, step in enumerate(STEPS) if "ssh_command=" in step.get("run", ""))
        self.assertLess(owner, manifest)
        self.assertLess(manifest, gate)
        self.assertLess(gate, remote)
        identity = next(step for step in STEPS if step.get("with", {}).get("name") == "jausi-identity-assets")
        self.assertEqual(identity["with"]["run-id"], "${{ steps.release.outputs.run-id }}")
        self.assertEqual(self.step("readiness")["env"]["EVIDENCE_JSON"], "${{ inputs.evidence_json }}")
        self.assertFalse(any(step.get("uses", "").startswith("actions/github-script") for step in STEPS))

    def test_exact_complete_current_evidence_passes_the_actual_gate(self):
        result = self.invoke("readiness")
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertIn("READY_FOR_HUMAN_REVIEW", result.stdout)

    def test_explicit_app_only_scope_defers_identity_evidence(self):
        keep = {"full_release_tests", "n_minus_one", "staging_deployed",
                "protected_smoke", "backup_restore", "capacity_gate"}
        self.report["checks"] = {key: value for key, value in self.report["checks"].items()
                                 if key in keep}
        self.assertNotEqual(self.invoke("readiness").returncode, 0)
        result = self.invoke("readiness", RELEASE_SCOPE="app-only")
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertIn("READY_FOR_HUMAN_REVIEW", result.stdout)
        for key in ("backup_restore", "capacity_gate", "protected_smoke"):
            with self.subTest(key=key):
                row = self.report["checks"].pop(key)
                self.assertNotEqual(self.invoke("readiness", RELEASE_SCOPE="app-only").returncode, 0)
                self.report["checks"][key] = row

    def test_v0_app_uses_verified_revision_and_selects_exact_promotion_command(self):
        # Git responses model a verified main checkout and its tested baseline.
        bin_dir = self.root / "bin"
        bin_dir.mkdir()
        git = bin_dir / "git"
        git.write_text("#!/bin/bash\ncase \"$1\" in\n"
                       "merge-base) exit 0;;\nrev-parse) echo \"$REVISION\";;\n"
                       "diff) exit \"$MIGRATIONS_CHANGED\";;\n*) exit 1;;\nesac\n")
        git.chmod(0o755)
        output = self.root / "output"
        for changed, expected in (("0", "promote"), ("1", "promote-v0")):
            output.write_text("")
            result = self.invoke("readiness", RELEASE_SCOPE="v0-app", BASELINE=BASELINE,
                                 EVIDENCE_JSON="{}", MIGRATIONS_CHANGED=changed,
                                 GITHUB_OUTPUT=str(output), PATH=f"{bin_dir}:{os.environ['PATH']}")
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            self.assertEqual(output.read_text().strip(), f"promotion-command={expected}")

    def test_invalid_release_scope_is_rejected(self):
        self.assertNotEqual(self.invoke("readiness", RELEASE_SCOPE="other").returncode, 0)

    def test_missing_failed_stale_or_other_release_evidence_stops_the_gate(self):
        mutations = (
            lambda report: report["checks"].pop("browser_google_login"),
            lambda report: report["checks"]["backup_restore"].update(passed=False),
            lambda report: report["checks"]["owner_mfa"].update(passed="true"),
            lambda report: report["checks"]["protected_smoke"].update(revision=BASELINE),
            lambda report: report["checks"]["verification_delivery"].update(
                recorded_at=(datetime.now(timezone.utc) - timedelta(hours=73)).isoformat()),
            lambda report: report.update(production_revision="c" * 40),
        )
        for mutation in mutations:
            report = json.loads(json.dumps(self.report))
            mutation(report)
            with self.subTest(report=report):
                self.assertNotEqual(self.invoke("readiness", EVIDENCE_JSON=json.dumps(report)).returncode, 0)

    def test_missing_malformed_or_duplicate_json_is_rejected(self):
        for report in ("", "{}", "not JSON", '{"checks":{},"checks":{}}'):
            with self.subTest(report=report):
                self.assertNotEqual(self.invoke("readiness", EVIDENCE_JSON=report).returncode, 0)

    def test_tampered_identity_bytes_and_different_manifest_are_rejected(self):
        archive = self.root / "identity-release/identity-assets.tar.gz"
        original = archive.read_bytes()
        archive.write_bytes(b"corrupt identity archive")
        self.assertNotEqual(self.invoke("readiness").returncode, 0)
        archive.write_bytes(original)
        self.release["identity_assets_sha256"] = "0" * 64
        self.write_release()
        self.assertNotEqual(self.invoke("readiness").returncode, 0)


if __name__ == "__main__":
    unittest.main()
