"""Contract checks for the optional read-only protected staging acceptance job."""
from pathlib import Path
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = yaml.load((ROOT / ".github/workflows/app-ci.yml").read_text(),
                     Loader=yaml.BaseLoader)


class ProtectedStagingWorkflowTest(unittest.TestCase):
    def test_is_explicit_opt_in_after_public_acceptance_on_main(self):
        option = WORKFLOW["on"]["workflow_dispatch"]["inputs"]["protected_staging_smoke"]
        self.assertEqual(option["default"], "false")
        job = WORKFLOW["jobs"]["staging-protected-acceptance"]
        self.assertEqual(job["needs"], ["staging-acceptance"])
        for guard in ("!cancelled()", "workflow_dispatch", "refs/heads/main",
                      "inputs.deploy_staging", "inputs.protected_staging_smoke",
                      "needs.staging-acceptance.result == 'success'"):
            self.assertIn(guard, job["if"])
        self.assertEqual(job["environment"], "netcup-staging-smoke")

    def test_only_uses_staging_smoke_secrets_and_read_only_script(self):
        job = WORKFLOW["jobs"]["staging-protected-acceptance"]
        step = next(s for s in job["steps"] if s.get("name") == "Read-only protected HTTPS checks")
        self.assertIn("scripts/staging_smoke.py --with-basic --revision", step["run"])
        self.assertEqual({name for name, value in step["env"].items() if "secrets." in value},
                         {"STAGING_SMOKE_HTTP_USER", "STAGING_SMOKE_HTTP_PASSWORD"})
        self.assertIn("staging-protected-acceptance", WORKFLOW["jobs"]["pipeline-summary"]["needs"])
        self.assertNotIn("staging-protected-acceptance", WORKFLOW["jobs"]["quality-gate"]["needs"])


if __name__ == "__main__":
    unittest.main()
