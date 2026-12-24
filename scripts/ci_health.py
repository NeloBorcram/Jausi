#!/usr/bin/env python3
"""Read recent GitHub Actions outcomes; no credentials, logs, or mutations."""
import argparse
from datetime import datetime
import json
import math
import os
import statistics
import subprocess
import sys

WORKFLOW = "app-ci.yml"
STREAMS = (
    ("pull_request", "pull_request", None),
    ("main_push", "push", "main"),
    ("manual_release", "workflow_dispatch", "main"),
)
COUNTS = (
    "success", "validation_failure", "obsolete_stage_check", "deployment_failure",
    "other_failure", "cancelled", "skipped", "pending", "other",
)
FAILURES = {"failure", "timed_out", "startup_failure", "action_required"}
ELAPSED = set(COUNTS[:5])


class QueryError(RuntimeError):
    """A read-only GitHub query could not be completed."""


def gh_json(args):
    env = {**os.environ, "GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1"}
    try:
        result = subprocess.run(
            ["gh", *args], check=True, capture_output=True, text=True, timeout=30, env=env
        )
        return json.loads(result.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        # Do not expose command stderr, response content, or authentication details.
        raise QueryError("GitHub read failed; check gh auth status and repository access.") from None


def classify(run, jobs):
    if run.get("status") != "completed":
        return "pending"
    conclusion = run.get("conclusion")
    if conclusion in {"success", "cancelled", "skipped"}:
        return conclusion
    if conclusion not in FAILURES:
        return "other"
    gate = next((job for job in jobs if job.get("name") == "Quality gate"), {})
    if gate.get("conclusion") in FAILURES:
        return "validation_failure"
    for job in jobs:
        if job.get("conclusion") not in FAILURES:
            continue
        if gate.get("conclusion") == "success" and job.get("name") == "Deploy staging" and any(
            step.get("name") == "Reject superseded main commits"
            and step.get("conclusion") == "failure"
            for step in job.get("steps") or []
        ):
            return "obsolete_stage_check"
        if job.get("name") in {"Deploy staging", "Staging public acceptance"}:
            return "deployment_failure"
    return "other_failure"


def elapsed_seconds(run):
    try:
        start, end = (
            datetime.fromisoformat(run[key].replace("Z", "+00:00"))
            for key in ("createdAt", "updatedAt")
        )
        seconds = (end - start).total_seconds()
        return seconds if seconds >= 0 else None
    except (KeyError, AttributeError, ValueError, TypeError):
        return None


def summarize(entries):
    counts = dict.fromkeys(COUNTS, 0)
    durations = []
    for run, jobs in entries:
        category = classify(run, jobs)
        counts[category] += 1
        elapsed = elapsed_seconds(run)
        if category in ELAPSED and elapsed is not None:
            durations.append(elapsed)
    durations.sort()
    size = len(durations)
    return {
        "total": sum(counts.values()),
        "counts": counts,
        "elapsed_seconds": {
            "sample": size,
            "p50": round(statistics.median(durations), 1) if size else None,
            "p95": round(durations[math.ceil(0.95 * size) - 1], 1) if size else None,
        },
    }


def collect(repo, limit):
    report = {}
    for name, event, branch in STREAMS:
        args = [
            "run", "list", "--repo", repo, "--workflow", WORKFLOW, "--event", event,
            "--limit", str(limit),
            "--json", "databaseId,status,conclusion,createdAt,updatedAt",
        ]
        if branch:
            args.extend(["--branch", branch])
        runs = gh_json(args)
        if not isinstance(runs, list):
            raise QueryError("Unexpected GitHub run response.")
        entries = []
        for run in runs:
            jobs = []
            if run.get("status") == "completed" and run.get("conclusion") in FAILURES:
                if not isinstance(run.get("databaseId"), int):
                    raise QueryError("Unexpected GitHub run identifier.")
                data = gh_json([
                    "run", "view", str(run["databaseId"]), "--repo", repo, "--json", "jobs",
                ])
                if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
                    raise QueryError("Unexpected GitHub job response.")
                jobs = data["jobs"]
            entries.append((run, jobs))
        report[name] = summarize(entries)
    return report


def render_report(report):
    labels = {
        "success": "Success",
        "validation_failure": "Quality gate failure",
        "obsolete_stage_check": "Obsolete-stage check failure*",
        "deployment_failure": "Deployment/acceptance failure",
        "other_failure": "Other failure",
        "cancelled": "Cancelled",
        "skipped": "Skipped",
        "pending": "Pending/in progress",
        "other": "Other outcome",
    }
    names = ("pull_request", "main_push", "manual_release")
    lines = [
        "| Outcome | Pull requests | Main pushes | Manual releases |",
        "| --- | ---: | ---: | ---: |",
    ]
    lines.extend(
        f"| {labels[key]} | " + " | ".join(str(report[name]["counts"][key]) for name in names) + " |"
        for key in COUNTS
    )
    lines.append("| Total | " + " | ".join(str(report[name]["total"]) for name in names) + " |")
    for key in ("p50", "p95", "sample"):
        values = [report[name]["elapsed_seconds"][key] for name in names]
        if key == "sample":
            label = "Elapsed sample"
            cells = [str(value) for value in values]
        else:
            label = f"Elapsed {key} (min)"
            cells = [f"{value / 60:.2f}" if value is not None else "—" for value in values]
        lines.append(f"| {label} | " + " | ".join(cells) + " |")
    lines.extend([
        "",
        "*Historical superseded-commit guard failed after a green quality gate.",
        "The step name is a proxy; logs are not read, so this is not proof of supersession.",
        "Elapsed = run creation to last update (includes queue/retries); completed successes/failures only.",
        "p50 = median; p95 = nearest rank. Outcomes are runs, not unique defects.",
    ])
    return "\n".join(lines)


def bounded_limit(value):
    try:
        limit = int(value)
    except ValueError:
        raise argparse.ArgumentTypeError("limit must be an integer") from None
    if not 1 <= limit <= 100:
        raise argparse.ArgumentTypeError("limit must be between 1 and 100")
    return limit


def main():
    parser = argparse.ArgumentParser(
        description="Read-only Jausi CI health report. Requires authenticated GitHub CLI (gh auth login).",
        epilog="Example: python3 scripts/ci_health.py --limit 30. Output is Markdown; --json emits metrics.",
    )
    parser.add_argument("--repo", default="NeloBorcram/Jausi", help="GitHub repository (owner/name)")
    parser.add_argument("--limit", type=bounded_limit, default=30, help="recent runs per stream, 1–100")
    parser.add_argument("--json", action="store_true", help="machine-readable output (elapsed seconds)")
    args = parser.parse_args()
    try:
        report = collect(args.repo, args.limit)
    except QueryError as error:
        print(str(error), file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2) if args.json else render_report(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
