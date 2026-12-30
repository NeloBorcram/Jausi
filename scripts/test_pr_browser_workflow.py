"""Exercise the browser checks' required/optional quality-gate behavior offline."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = yaml.load(
    (ROOT / ".github/workflows/app-ci.yml").read_text(), Loader=yaml.BaseLoader
)


class PrBrowserWorkflowTest(unittest.TestCase):
    def test_stacked_prs_are_eligible_without_a_base_branch_allowlist(self):
        event = WORKFLOW["on"]["pull_request"] or {}
        self.assertNotIn("branches", event)
        self.assertNotIn("branches-ignore", event)

    def test_fixture_check_is_required_for_app_changes_but_not_docs_only(self):
        step = next(s for s in WORKFLOW["jobs"]["changes"]["steps"]
                    if s.get("id") == "focus")
        self.assertEqual(step["env"]["FRONTEND"], "${{ steps.filter.outputs.frontend }}")
        self.assertEqual(step["env"]["BACKEND"], "${{ steps.filter.outputs.backend }}")
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "output"
            for frontend, backend, required in (
                ("false", "false", False), ("true", "false", True),
                ("false", "true", True), ("true", "true", True),
            ):
                output.write_text("")
                result = subprocess.run(
                    ["bash", "-c", step["run"]], cwd=directory,
                    env={**os.environ, "GITHUB_OUTPUT": str(output),
                         "FRONTEND": frontend, "BACKEND": backend},
                    capture_output=True, text=True, check=False,
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(f"enabled={str(required).lower()}", output.read_text())

    def test_missing_or_failed_required_browser_check_blocks_the_gate(self):
        gate = WORKFLOW["jobs"]["quality-gate"]
        self.assertIn("keyboard-focus", gate["needs"])
        self.assertIn("e2e", gate["needs"])
        self.assertIn("identity-integration", gate["needs"])
        step = gate["steps"][0]
        self.assertEqual(step["env"]["FOCUS_RESULT"], "${{ needs.keyboard-focus.result }}")
        self.assertEqual(step["env"]["E2E_RESULT"], "${{ needs.e2e.result }}")
        with tempfile.TemporaryDirectory() as directory:
            base = {
                **os.environ,
                "CHANGES_RESULT": "success", "REPOSITORY_RESULT": "success",
                "IDENTITY_EXPECTED": "false", "IDENTITY_RESULT": "skipped",
                "FRONTEND_EXPECTED": "true", "FRONTEND_RESULT": "success",
                "BACKEND_EXPECTED": "true", "BACKEND_RESULT": "success",
                "BUILD_EXPECTED": "false", "BUILD_RESULT": "skipped",
                "E2E_EXPECTED": "false", "E2E_RESULT": "skipped",
                "E2E_MODE": "not requested",
                "COMPATIBILITY_RESULT": "skipped", "GITHUB_SHA": "a" * 40,
                "GITHUB_STEP_SUMMARY": str(Path(directory) / "summary"),
                "FOCUS_EXPECTED": "true", "FOCUS_RESULT": "success",
            }
            cases = (
                ("true", "success", True), ("false", "skipped", True),
                ("true", "failure", False), ("true", "cancelled", False),
                ("true", "skipped", False), ("true", "", False),
            )
            for prefix in ("FOCUS", "E2E", "IDENTITY"):
                for required, outcome, successful in cases:
                    with self.subTest(prefix=prefix, required=required, outcome=outcome):
                        env = dict(base, **{
                            f"{prefix}_EXPECTED": required, f"{prefix}_RESULT": outcome
                        })
                        result = subprocess.run(
                            ["bash", "-c", step["run"]], env=env,
                            capture_output=True, text=True, check=False,
                        )
                        self.assertEqual(result.returncode == 0, successful,
                                         (required, outcome, result.stdout, result.stderr))

    def test_release_smoke_is_default_and_full_browser_audit_is_explicit(self):
        dispatch = WORKFLOW["on"]["workflow_dispatch"]["inputs"]
        self.assertEqual(dispatch["full_browser_suite"]["type"], "boolean")
        self.assertEqual(dispatch["full_browser_suite"]["default"], "false")
        e2e = WORKFLOW["jobs"]["e2e"]
        self.assertEqual(e2e["if"], "github.event_name == 'workflow_dispatch'")
        self.assertIn("inputs.full_browser_suite", e2e["strategy"]["matrix"]["shard"])
        self.assertIn("'[1,2,3,4,5]' || '[1]'", e2e["strategy"]["matrix"]["shard"])
        step = next(s for s in e2e["steps"] if s.get("name") == "Run end-to-end tests")
        self.assertEqual(step["env"]["FULL_BROWSER_SUITE"], "${{ inputs.full_browser_suite }}")
        self.assertIn("npm run test:e2e:smoke", step["run"])
        self.assertIn('npm run test:e2e -- --shard="$SHARD/5"', step["run"])

    def test_smoke_manifest_preserves_core_files_and_full_suite(self):
        frontend = ROOT / "frontend"
        commands = json.loads((frontend / "package.json").read_text())["scripts"]
        self.assertEqual(commands["test:e2e"], "playwright test")
        suites = json.loads((frontend / "e2e-suites.json").read_text())
        self.assertEqual(set(suites["smoke"]), {
            "account.spec.ts", "account-switch-save.spec.ts", "pantry.spec.ts",
            "recipes.spec.ts", "quick-pantry.spec.ts", "offline.spec.ts",
            "accessibility.spec.ts", "starter-catalog.spec.ts", "matching.spec.ts",
        })
        self.assertEqual(set(suites["fixtures"]), {
            "admin-status-focus.spec.ts", "admin-account-experience.spec.ts",
            "preference-wizard.spec.ts", "catalogue-contract-smoke.spec.ts",
            "shopping-cooking-fixture.spec.ts", "household-invitation-fixture.spec.ts",
            "adaptive-cooking-fixture.spec.ts",
            "recipe-oauth-consent-fixture.spec.ts",
            "recipe-oauth-connections-fixture.spec.ts",
        })
        for files in suites.values():
            self.assertEqual(len(set(files)), len(files))
            for file in files:
                self.assertTrue((frontend / "e2e" / file).is_file(), file)
        self.assertEqual(commands["test:e2e:smoke"], "node scripts/run-browser-suite.mjs smoke")
        self.assertEqual(commands["test:e2e:fixtures"], "node scripts/run-browser-suite.mjs fixtures")

    def test_browser_job_cannot_deploy_or_use_an_environment(self):
        job = WORKFLOW["jobs"]["keyboard-focus"]
        self.assertNotIn("environment", job)
        self.assertIn("needs.changes.outputs.focus == 'true'", job["if"])
        self.assertIn("github.event_name == 'workflow_dispatch'",
                      WORKFLOW["jobs"]["staging"]["if"])
        self.assertIn("inputs.deploy_staging", WORKFLOW["jobs"]["staging"]["if"])


if __name__ == "__main__":
    unittest.main()
