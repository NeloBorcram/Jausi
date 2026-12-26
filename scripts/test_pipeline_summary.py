"""Contract tests for the CI overview; no GitHub credentials or live deployment."""
from pathlib import Path
import unittest

import yaml

from scripts import pipeline_summary


class PipelineSummaryTest(unittest.TestCase):
    def render(self, results, **overrides):
        args = {
            "event": "workflow_dispatch", "revision": "a" * 40,
            "version": "0.3.0", "repository": "NeloBorcram/Jausi",
            "run_id": "123", "staging_requested": True,
            "full_browser_suite": False,
        }
        args.update(overrides)
        return pipeline_summary.render(results, **args)

    def test_summary_is_observational_and_not_a_quality_gate_dependency(self):
        workflow = yaml.load(
            (Path(__file__).resolve().parents[1] / ".github/workflows/app-ci.yml").read_text(),
            Loader=yaml.BaseLoader,
        )
        jobs = workflow["jobs"]
        summary = jobs["pipeline-summary"]
        self.assertIn("always()", summary["if"])
        self.assertNotIn("environment", summary)
        self.assertEqual(summary["permissions"], {"contents": "read"})
        self.assertEqual(set(summary["needs"]), set(jobs) - {"pipeline-summary"})
        self.assertNotIn("pipeline-summary", jobs["staging"]["needs"])
        self.assertNotIn("pipeline-summary", jobs["quality-gate"]["needs"])

    def test_release_requires_all_relevant_results_before_reporting_staging_accepted(self):
        results = {"quality-gate": {"result": "success"},
                   "staging": {"result": "success"},
                   "staging-acceptance": {"result": "success"}}
        summary = self.render(results)
        self.assertIn("Staging public checks passed", summary)
        self.assertIn("Production: separate owner decision required", summary)
        self.assertIn("0.3.0", summary)
        self.assertIn("https://github.com/NeloBorcram/Jausi/actions/runs/123", summary)
        for job in ("quality-gate", "staging", "staging-acceptance"):
            for status in ("skipped", "failure", "cancelled", ""):
                changed = {**results, job: {"result": status}}
                self.assertNotIn("Staging public checks passed", self.render(changed))

    def test_review_and_test_only_runs_are_not_reported_as_deployed(self):
        for event in ("pull_request", "push", "workflow_dispatch"):
            result = self.render({"quality-gate": {"result": "success"}},
                                 event=event, staging_requested=False)
            self.assertIn("No staging deployment requested", result)
            self.assertNotIn("Staging public checks passed", result)

    def test_report_distinguishes_full_and_smoke_and_never_renders_raw_values(self):
        results = {"e2e": {"result": "success"},
                   "untrusted|<tag>": {"result": "<script>"}}
        for full, label in ((False, "Essential browser smoke"),
                            (True, "Full browser suite")):
            summary = self.render(results, full_browser_suite=full)
            self.assertIn(label, summary)
            self.assertNotIn("<tag>", summary)
            self.assertNotIn("<script>", summary)
        with self.assertRaises(ValueError):
            self.render(results, repository="bad|repo")
        with self.assertRaises(ValueError):
            self.render(results, version="unsafe\n# heading")


if __name__ == "__main__":
    unittest.main()
