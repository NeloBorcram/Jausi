"""Exercise the actual manual release selector against a real temporary Git history."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]


class ExactReleaseSelectionTest(unittest.TestCase):
    def test_only_exact_or_omitted_expected_revision_is_accepted(self):
        workflow = yaml.safe_load((ROOT / ".github/workflows/app-ci.yml").read_text())
        step = next(s for s in workflow["jobs"]["changes"]["steps"]
                    if s.get("name") == "Validate manual release selection")
        self.assertIn("EXPECTED_REVISION", step["env"])
        with tempfile.TemporaryDirectory() as directory:
            def git(*args):
                return subprocess.check_output(["git", "-C", directory, *args], text=True,
                                               stderr=subprocess.DEVNULL).strip()
            git("init", "-q")
            git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.org",
                "commit", "--allow-empty", "-qm", "base")
            baseline = git("rev-parse", "HEAD")
            git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.org",
                "commit", "--allow-empty", "-qm", "candidate")
            head = git("rev-parse", "HEAD")
            env = dict(os.environ, BASELINE=baseline, GITHUB_SHA=head, GITHUB_REF="refs/heads/main",
                       DEPLOY_STAGING="false", PROTECTED_STAGING_SMOKE="false", STAGING_ENABLED="true")
            env.pop("EXPECTED_REVISION", None)
            for value, expected in ((None, 0), ("", 0), (head, 0), (baseline, 1), ("wrong", 1)):
                with self.subTest(value=value):
                    result = subprocess.run(["bash", "-c", step["run"]], cwd=directory,
                                            env=env if value is None else dict(env, EXPECTED_REVISION=value),
                                            capture_output=True, text=True, timeout=10)
                    self.assertEqual(result.returncode, expected, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
