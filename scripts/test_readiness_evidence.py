"""Readiness attestations require exact deployed artifacts and complete current evidence."""
import importlib.util
from datetime import datetime, timezone
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location("readiness_evidence", Path(__file__).with_name("readiness_evidence.py"))
evidence = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(evidence)
NOW = datetime(2026, 12, 25, 12, tzinfo=timezone.utc)
REV = "a" * 40
BASE = "b" * 40
APP = "c" * 64
ASSETS = "d" * 64

class ReadinessEvidenceTest(unittest.TestCase):
    def report(self):
        return {"schema_version":1,"revision":REV,"production_revision":BASE,"app_sha256":APP,"identity_assets_sha256":ASSETS,"checks":{key:{"passed":True,"revision":REV,"recorded_at":"2026-12-25T10:00:00Z","evidence_url":"https://github.com/NeloBorcram/Jausi/actions/runs/123"} for key in evidence.REQUIRED}}
    def test_missing_failed_stale_or_wrong_revision_never_appears_ready(self):
        for mutation in (lambda r:r["checks"].pop("deletion_recovery"),lambda r:r["checks"]["protected_smoke"].update(passed=False),lambda r:r["checks"]["owner_mfa"].update(revision=BASE),lambda r:r["checks"]["backup_restore"].update(recorded_at="2025-01-01T10:00:00Z"),lambda r:r["checks"]["browser_google_login"].update(evidence_url="http://example.org")):
            report=self.report();mutation(report)
            self.assertTrue(evidence.blockers(report,REV,BASE,APP,ASSETS,NOW))
    def test_exact_complete_current_evidence_is_ready_for_review(self):
        self.assertEqual([],evidence.blockers(self.report(),REV,BASE,APP,ASSETS,NOW))

    def test_development_owner_requires_explicit_fresh_evidence_and_no_conflicting_mfa(self):
        report = self.report()
        checks = report["checks"]
        row = checks.pop("owner_mfa")
        def failures():
            return evidence.blockers(report, REV, BASE, APP, ASSETS, NOW)
        self.assertIn("owner_mfa", failures())
        checks["owner_subject_exception"] = row
        self.assertEqual([], failures())
        checks["owner_mfa"] = dict(row, passed=False)
        self.assertTrue(failures())
        del checks["owner_mfa"]
        row["revision"] = BASE
        self.assertIn("owner_subject_exception", failures())

    def test_existing_oidc_requires_positive_google_browser_and_production_identity_evidence(self):
        report = self.report()
        scope = {"scope": "existing-oidc-app"}
        self.assertEqual([], evidence.blockers(report, REV, BASE, APP, ASSETS, NOW, **scope))
        report["checks"].pop("owner_mfa")
        self.assertEqual([], evidence.blockers(report, REV, BASE, APP, ASSETS, NOW, **scope))
        report["checks"].pop("browser_google_login")
        report["checks"].pop("production_identity_preflight")
        self.assertEqual(["browser_google_login", "production_identity_preflight"],
                         evidence.blockers(report, REV, BASE, APP, ASSETS, NOW, **scope))
    def test_different_deployed_artifact_or_production_baseline_blocks(self):
        for field in ("app_sha256","identity_assets_sha256","production_revision"):
            report=self.report();report[field]="0"*len(report[field]);self.assertTrue(evidence.blockers(report,REV,BASE,APP,ASSETS,NOW))
    def test_boolean_like_values_future_and_unknown_schema_are_not_evidence(self):
        for mutation in (lambda r:r.update(schema_version=True),lambda r:r["checks"]["full_release_tests"].update(passed="true"),lambda r:r["checks"]["n_minus_one"].update(recorded_at="2027-01-01T10:00:00Z")):
            report=self.report();mutation(report);self.assertTrue(evidence.blockers(report,REV,BASE,APP,ASSETS,NOW))

    def test_only_successful_manual_main_release_runs_are_valid_sources(self):
        run={"id":123,"event":"workflow_dispatch","head_branch":"main","head_sha":REV,"status":"completed","conclusion":"success","path":".github/workflows/app-ci.yml","repository":{"full_name":"NeloBorcram/Jausi"}}
        self.assertEqual(REV,evidence.source_revision(run,123))
        for field,value in (("event","pull_request"),("head_branch","feature"),("conclusion","failure"),("path",".github/workflows/other.yml"),("id",124)):
            broken={**run,field:value}
            with self.assertRaises(ValueError):evidence.source_revision(broken,123)
        with self.assertRaises(ValueError):evidence.source_revision({**run,"repository":{"full_name":"other/fork"}},123)

if __name__ == "__main__": unittest.main()
