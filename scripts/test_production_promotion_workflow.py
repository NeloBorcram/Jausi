"""Offline regression tests for the actual promotion workflow shell steps."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]
STEPS = yaml.safe_load((ROOT / ".github/workflows/netcup-deploy.yml").read_text())["jobs"]["deploy"]["steps"]
SELECT_RUN = next(s["run"] for s in STEPS if s.get("id") == "release")
VERIFY_MANIFEST = next(s["run"] for s in STEPS if s.get("id") == "manifest")
REVISION = "a" * 40
BASELINE = "b" * 40
COMPLETE = "Quality gate\nDeploy staging\nStaging public acceptance\nDeployable artifact\nN-1 database and API compatibility"


class PromotionWorkflowTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.output = self.root / "output"
        self.summary = self.root / "summary"
        self.calls = self.root / "calls"
        gh = self.root / "gh"
        gh.write_text("""#!/bin/bash
set -eu
printf '%s\\n' "$*" >> "$CALLS"
if [[ "$1 $2" == 'run list' ]]; then
    printf '%s\\n' 41 42
elif [[ "$1 $2" == 'run view' ]]; then
    [[ "$3" == 41 ]] && printf '%s\\n' "$JOBS_41" || printf '%s\\n' "$JOBS_42"
else
    exit 1
fi
""")
        gh.chmod(0o755)
        self.jar = self.root / "app.jar"
        self.jar.write_bytes(b"fixture jar")
        self.digest = hashlib.sha256(self.jar.read_bytes()).hexdigest()
        (self.root / "app.jar.sha256").write_text(f"{self.digest}  app.jar\n")
        self.manifest = {
            "revision": REVISION, "sha256": self.digest,
            "run_id": "42", "compatibility_base": BASELINE,
        }

    def invoke(self, script, **extra):
        env = dict(os.environ, PATH=str(self.root) + ":" + os.environ["PATH"],
                   ACTION="promote", REVISION=REVISION, RUN_ID="42",
                   GITHUB_REPOSITORY="example/project", GITHUB_OUTPUT=str(self.output),
                   GITHUB_STEP_SUMMARY=str(self.summary), CALLS=str(self.calls),
                   JOBS_41="", JOBS_42="")
        env.update(extra)
        return subprocess.run(["bash", "-c", script], cwd=self.root, env=env,
                              capture_output=True, text=True, timeout=15)

    def verify_manifest(self, **changes):
        (self.root / "release-manifest.json").write_text(json.dumps(self.manifest | changes))
        return self.invoke(VERIFY_MANIFEST)

    def test_selects_complete_manual_release_only(self):
        partial = COMPLETE.replace("\nN-1 database and API compatibility", "")
        result = self.invoke(SELECT_RUN, JOBS_41=partial, JOBS_42=COMPLETE)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertEqual(self.output.read_text(), "run-id=42\n")
        query = self.calls.read_text().splitlines()[0]
        for required in ("--workflow app-ci.yml", "--event workflow_dispatch",
                         "--branch main", "--commit " + REVISION, "--status success"):
            self.assertIn(required, query)

    def test_rejects_missing_required_release_jobs(self):
        for job in ("Staging public acceptance", "Deployable artifact",
                    "N-1 database and API compatibility"):
            with self.subTest(job=job):
                jobs = COMPLETE.replace("\n" + job, "")
                self.assertNotEqual(self.invoke(SELECT_RUN, JOBS_41=jobs, JOBS_42=jobs).returncode, 0)
                self.assertFalse(self.output.exists())

    def test_manifest_binds_candidate_digest_run_and_distinct_baseline(self):
        result = self.verify_manifest()
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertEqual(self.output.read_text(), f"digest={self.digest}\nbaseline={BASELINE}\n")
        for mutation in (
            {"revision": BASELINE}, {"sha256": "0" * 64}, {"run_id": "41"},
            {"compatibility_base": REVISION}, {"compatibility_base": "legacy"},
        ):
            with self.subTest(mutation=mutation):
                self.output.unlink(missing_ok=True)
                self.assertNotEqual(self.verify_manifest(**mutation).returncode, 0)
                self.assertFalse(self.output.exists())
        self.jar.write_bytes(b"tampered jar")
        self.assertNotEqual(self.verify_manifest().returncode, 0)
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
