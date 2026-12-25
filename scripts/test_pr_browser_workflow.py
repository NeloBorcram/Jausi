"""Exercise the browser check's required/optional quality-gate behavior offline."""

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

    def test_focus_detection_uses_the_checked_out_regression_file(self):
        step = next(s for s in WORKFLOW["jobs"]["changes"]["steps"]
                    if s.get("id") == "focus")
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "output"
            for present in (False, True):
                if present:
                    regression = Path(directory) / "frontend/e2e/admin-status-focus.spec.ts"
                    regression.parent.mkdir(parents=True)
                    regression.touch()
                output.write_text("")
                result = subprocess.run(
                    ["bash", "-c", step["run"]], cwd=directory,
                    env={**os.environ, "GITHUB_OUTPUT": str(output)},
                    capture_output=True, text=True, check=False,
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(f"enabled={str(present).lower()}", output.read_text())

    def test_missing_or_failed_required_browser_check_blocks_the_gate(self):
        gate = WORKFLOW["jobs"]["quality-gate"]
        self.assertIn("keyboard-focus", gate["needs"])
        step = gate["steps"][0]
        self.assertEqual(step["env"]["FOCUS_RESULT"], "${{ needs.keyboard-focus.result }}")
        with tempfile.TemporaryDirectory() as directory:
            for required, outcome, successful in (
                ("true", "success", True), ("false", "skipped", True),
                ("true", "failure", False), ("true", "cancelled", False),
                ("true", "skipped", False), ("true", "", False),
            ):
                env = {
                    **os.environ,
                    "CHANGES_RESULT": "success", "REPOSITORY_RESULT": "success",
                    "FRONTEND_EXPECTED": "true", "FRONTEND_RESULT": "success",
                    "BACKEND_EXPECTED": "true", "BACKEND_RESULT": "success",
                    "BUILD_EXPECTED": "false", "BUILD_RESULT": "skipped",
                    "E2E_EXPECTED": "false", "E2E_RESULT": "skipped",
                    "COMPATIBILITY_RESULT": "skipped", "GITHUB_SHA": "a" * 40,
                    "GITHUB_STEP_SUMMARY": str(Path(directory) / "summary"),
                    "FOCUS_EXPECTED": required, "FOCUS_RESULT": outcome,
                }
                result = subprocess.run(
                    ["bash", "-c", step["run"]], env=env,
                    capture_output=True, text=True, check=False,
                )
                self.assertEqual(result.returncode == 0, successful,
                                 (required, outcome, result.stdout, result.stderr))

    def test_browser_job_cannot_deploy_or_use_an_environment(self):
        job = WORKFLOW["jobs"]["keyboard-focus"]
        self.assertNotIn("environment", job)
        self.assertIn("needs.changes.outputs.focus == 'true'", job["if"])
        self.assertIn("github.event_name == 'workflow_dispatch'",
                      WORKFLOW["jobs"]["staging"]["if"])
        self.assertIn("inputs.deploy_staging", WORKFLOW["jobs"]["staging"]["if"])


if __name__ == "__main__":
    unittest.main()
