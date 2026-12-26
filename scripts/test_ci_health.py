"""Synthetic fixtures for the read-only CI health report."""
import json
import unittest
from unittest.mock import patch

from scripts import ci_health


def run(conclusion="success", status="completed", duration=60, run_id=1):
    return {
        "databaseId": run_id,
        "conclusion": conclusion,
        "status": status,
        "createdAt": "2026-12-24T12:00:00Z",
        "updatedAt": f"2026-12-24T12:{duration // 60:02}:{duration % 60:02}Z",
    }


def job(name, conclusion, steps=()):
    return {"name": name, "conclusion": conclusion, "steps": list(steps)}


class CiHealthTest(unittest.TestCase):
    def test_validation_failure_is_not_counted_as_deployment_failure(self):
        jobs = [job("Quality gate", "failure"), job("Deploy staging", "skipped")]
        self.assertEqual(ci_health.classify(run("failure"), jobs), "validation_failure")

    def test_obsolete_stage_check_is_distinguished_from_actual_deployment_failure(self):
        gate = job("Quality gate", "success")
        stage = job("Deploy staging", "failure", [
            {"name": "Reject superseded main commits", "conclusion": "failure"}
        ])
        self.assertEqual(ci_health.classify(run("failure"), [gate, stage]), "obsolete_stage_check")
        for stage_name in ("Deploy staging", "Staging public acceptance", "Staging protected acceptance"):
            actual = job(stage_name, "failure")
            self.assertEqual(ci_health.classify(run("failure"), [gate, actual]), "deployment_failure")

    def test_non_success_outcomes_and_unknown_failure_remain_distinct(self):
        for conclusion, status, expected in (
            ("", "in_progress", "pending"),
            ("cancelled", "completed", "cancelled"),
            ("skipped", "completed", "skipped"),
            ("failure", "completed", "other_failure"),
            ("success", "completed", "success"),
        ):
            self.assertEqual(ci_health.classify(run(conclusion, status), []), expected)

    def test_elapsed_percentiles_ignore_cancelled_pending_or_invalid_timing(self):
        entries = [
            (run(duration=60), []),
            (run("failure", duration=120), [job("Quality gate", "failure")]),
            (run(duration=180), []),
            (run("cancelled", duration=600), []),
            (run("", "in_progress", duration=900), []),
            ({**run(), "updatedAt": "not-a-timestamp"}, []),
        ]
        result = ci_health.summarize(entries)
        self.assertEqual(result["total"], 6)
        self.assertEqual(result["counts"]["success"], 3)
        self.assertEqual(result["counts"]["validation_failure"], 1)
        self.assertEqual(result["counts"]["cancelled"], 1)
        self.assertEqual(result["counts"]["pending"], 1)
        self.assertEqual(result["elapsed_seconds"], {"sample": 3, "p50": 120, "p95": 180})

    def test_empty_history_has_no_percentiles(self):
        result = ci_health.summarize([])
        self.assertEqual(result["total"], 0)
        self.assertEqual(result["elapsed_seconds"], {"sample": 0, "p50": None, "p95": None})

    def test_collection_queries_pr_push_manual_and_only_failed_run_jobs(self):
        def read(args):
            if args[:2] == ["run", "list"]:
                event = args[args.index("--event") + 1]
                if event == "pull_request":
                    self.assertNotIn("--branch", args)
                    return [run("failure", run_id=19), run(run_id=20)]
                self.assertEqual(args[args.index("--branch") + 1], "main")
                self.assertIn(event, ("push", "workflow_dispatch"))
                return []
            self.assertEqual(args[:3], ["run", "view", "19"])
            return {"jobs": [job("Quality gate", "failure")]}
        with patch.object(ci_health, "gh_json", side_effect=read) as gh:
            result = ci_health.collect("owner/repo", 10)
        self.assertEqual(gh.call_count, 4)
        self.assertEqual(result["pull_request"]["counts"]["validation_failure"], 1)
        self.assertEqual(result["main_push"]["total"], 0)
        self.assertEqual(result["manual_release"]["total"], 0)

    def test_job_durations_include_completed_successes_and_failures_only(self):
        def timed(name, conclusion, duration, status="completed", start="2026-12-24T12:00:00Z"):
            return {**job(name, conclusion), "status": status, "startedAt": start,
                    "completedAt": f"2026-12-24T12:{duration // 60:02}:{duration % 60:02}Z"}

        entries = [
            (run(), [timed("Backend", "success", 60), timed("Browser", "success", 30)]),
            (run("failure"), [timed("Backend", "failure", 120), timed("Browser", "skipped", 0)]),
            (run("cancelled"), [timed("Backend", "cancelled", 999)]),
            (run("failure"), [timed("Backend", "failure", 90, start="bad")]),
            (run(), [timed("Backend", "success", 0, status="in_progress")]),
            (run(), [timed("Backend", "success", 0, start="2026-12-24T12:01:00Z")]),
        ]
        metrics = ci_health.summarize(entries, per_job=True)["jobs"]
        self.assertEqual(metrics["Backend"], {"sample": 2, "p50": 90, "p95": 120})
        self.assertEqual(metrics["Browser"], {"sample": 1, "p50": 30, "p95": 30})
        self.assertNotIn("jobs", ci_health.summarize(entries))

    def test_opt_in_queries_successful_job_timings_without_querying_pending(self):
        def read(args):
            if args[:2] == ["run", "list"]:
                if args[args.index("--event") + 1] == "pull_request":
                    return [run("failure", run_id=19), run(run_id=20),
                            run("", status="in_progress", run_id=21)]
                return []
            self.assertIn(args[2], ("19", "20"))
            return {"jobs": [
                {**job("Quality gate", "success"), "status": "completed",
                 "startedAt": "2026-12-24T12:00:00Z", "completedAt": "2026-12-24T12:00:01Z"}
            ]}

        with patch.object(ci_health, "gh_json", side_effect=read) as gh:
            result = ci_health.collect("owner/repo", 10, per_job=True)
        self.assertEqual(gh.call_count, 5)
        self.assertEqual(result["pull_request"]["jobs"]["Quality gate"]["sample"], 2)
        self.assertEqual(result["main_push"]["jobs"], {})

    def test_markdown_opt_in_metrics_escape_untrusted_job_names(self):
        entries = [(run(), [{**job("<script>|line\nbreak", "success"),
                    "status": "completed", "startedAt": "2026-12-24T12:00:00Z",
                    "completedAt": "2026-12-24T12:01:00Z"}])]
        report = {name: ci_health.summarize(entries if name == "pull_request" else [],
                                          per_job=True)
                  for name, *_ in ci_health.STREAMS}
        markdown = ci_health.render_report(report)
        self.assertIn("Per-job execution", markdown)
        self.assertIn("&lt;script&gt;\\|line break", markdown)
        self.assertNotIn("<script>", markdown)
        self.assertIn("| 1 | 1.00 | 1.00 |", markdown)

    def test_gh_failure_does_not_expose_raw_stderr(self):
        with patch.object(ci_health.subprocess, "run") as process:
            process.side_effect = ci_health.subprocess.CalledProcessError(
                1, ["gh"], stderr="private details"
            )
            with self.assertRaises(ci_health.QueryError) as error:
                ci_health.gh_json(["run", "list"])
        self.assertNotIn("private details", str(error.exception))

    def test_json_read_returns_only_parsed_result(self):
        with patch.object(ci_health.subprocess, "run") as process:
            process.return_value.stdout = json.dumps([run()])
            self.assertEqual(ci_health.gh_json(["run", "list"]), [run()])
        self.assertEqual(process.call_args.args[0], ["gh", "run", "list"])
        self.assertTrue(process.call_args.kwargs["check"])


if __name__ == "__main__":
    unittest.main()
