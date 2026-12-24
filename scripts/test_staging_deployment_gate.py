"""Offline regression tests for the staging deployment and acceptance gates.

Model the small conjunction-only subset used by this workflow's job conditions.
GitHub defaults to success() unless a status-check function is present. A skip
can propagate along the needs chain even when an intermediate gate succeeds.
See https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
and https://docs.github.com/en/actions/reference/workflows-and-actions/expressions.
"""

from pathlib import Path
import re
import unittest

import yaml


WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/app-ci.yml"
STATUS_FUNCTION = re.compile(r"\b(always|cancelled|success|failure)\s*\(")


def evaluate(condition, context, *, cancelled=False, ancestors_succeeded=False):
    """Evaluate the real job condition for a scenario, not a copy of the gate."""
    condition = condition.strip().removeprefix("${{").removesuffix("}}").strip()
    status = {
        "always()": True,
        "cancelled()": cancelled,
        "success()": ancestors_succeeded and not cancelled,
    }
    if not STATUS_FUNCTION.search(condition) and not status["success()"]:
        return False

    def value(term):
        term = term.strip()
        if term.startswith("!"):
            return not value(term[1:])
        if term in status:
            return status[term]
        if term in ("true", "false"):
            return term == "true"
        if term.startswith("'") and term.endswith("'"):
            return term[1:-1]
        if term in context:
            return context[term]
        raise AssertionError(f"Unsupported gate term: {term}")

    def clause(expression):
        terms = expression.split("==")
        if len(terms) == 2:
            return value(terms[0]) == value(terms[1])
        if len(terms) == 1:
            return bool(value(terms[0]))
        raise AssertionError(f"Unsupported gate clause: {expression}")

    return all(clause(part.strip()) for part in condition.split("&&"))


class StagingDeploymentGateTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.jobs = yaml.safe_load(WORKFLOW.read_text())["jobs"]

    def scenario(self, job, *, result="success", event="workflow_dispatch",
                 ref="refs/heads/main", requested=True, enabled="true",
                 cancelled=False, ancestors_succeeded=False):
        context = {
            "github.event_name": event,
            "github.ref": ref,
            "inputs.deploy_staging": requested,
            "vars.NETCUP_STAGING_ENABLED": enabled,
            "needs.quality-gate.result": result,
            "needs.staging.result": result,
        }
        return evaluate(self.jobs[job]["if"], context, cancelled=cancelled,
                        ancestors_succeeded=ancestors_succeeded)

    def test_release_can_deploy_after_intentional_backend_skip(self):
        gate = self.jobs["quality-gate"]
        self.assertIn("backend", gate["needs"])
        self.assertIn("always()", gate["if"])
        self.assertIn("quality-gate", self.jobs["staging"]["needs"])
        # The manual build can leave the separate backend job skipped; the
        # quality gate explicitly validates which skips are permitted.
        self.assertTrue(self.scenario("staging"))

    def test_staging_rejects_unsuccessful_quality_gate(self):
        for result in ("failure", "cancelled", "skipped"):
            with self.subTest(result=result):
                self.assertFalse(self.scenario("staging", result=result))

    def test_staging_requires_explicit_deploy_request_on_main(self):
        for overrides in ({"event": "push"}, {"event": "pull_request"},
                          {"ref": "refs/heads/feature"}, {"requested": False},
                          {"enabled": "false"}, {"enabled": ""}):
            with self.subTest(overrides=overrides):
                self.assertFalse(self.scenario("staging", ancestors_succeeded=True,
                                               **overrides))

    def test_cancelled_workflow_cannot_start_deployment(self):
        # Cancellation may arrive after the quality gate already succeeded.
        self.assertFalse(self.scenario("staging", cancelled=True,
                                       ancestors_succeeded=True))

    def test_acceptance_can_follow_successful_deployment_despite_skipped_ancestor(self):
        self.assertIn("staging", self.jobs["staging-acceptance"]["needs"])
        self.assertTrue(self.scenario("staging-acceptance"))

    def test_acceptance_rejects_unsuccessful_deployment(self):
        for result in ("failure", "cancelled", "skipped"):
            with self.subTest(result=result):
                self.assertFalse(self.scenario("staging-acceptance", result=result))

    def test_acceptance_rejects_cancelled_workflow_and_other_ref(self):
        self.assertFalse(self.scenario("staging-acceptance", cancelled=True,
                                       ancestors_succeeded=True))
        self.assertFalse(self.scenario("staging-acceptance", ref="refs/heads/feature",
                                       ancestors_succeeded=True))


if __name__ == "__main__":
    unittest.main()
