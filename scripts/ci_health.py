#!/usr/bin/env python3
"""Read recent GitHub Actions outcomes; no credentials, logs, or mutations."""
import argparse
from datetime import datetime
from html import escape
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
        if job.get("name") in {"Deploy staging", "Staging public acceptance", "Staging protected acceptance"}:
            return "deployment_failure"
    return "other_failure"


def elapsed_seconds(run, start_key="createdAt", end_key="updatedAt"):
    try:
        start, end = (
            datetime.fromisoformat(run[key].replace("Z", "+00:00"))
            for key in (start_key, end_key)
        )
        seconds = (end - start).total_seconds()
        return seconds if seconds >= 0 else None
    except (KeyError, AttributeError, ValueError, TypeError):
        return None


def duration_statistics(durations):
    values = sorted(durations)
    size = len(values)
    return {
        "sample": size,
        "p50": round(statistics.median(values), 1) if size else None,
        "p95": round(values[math.ceil(0.95 * size) - 1], 1) if size else None,
    }


def summarize(entries, *, per_job=False):
    counts = dict.fromkeys(COUNTS, 0)
    durations = []
    job_durations = {}
    for run, jobs in entries:
        category = classify(run, jobs)
        counts[category] += 1
        elapsed = elapsed_seconds(run)
        if category in ELAPSED and elapsed is not None:
            durations.append(elapsed)
        if per_job and category in ELAPSED:
            for job in jobs:
                if job.get("status") != "completed" or job.get("conclusion") not in {"success", *FAILURES}:
                    continue
                name = job.get("name")
                duration = elapsed_seconds(job, "startedAt", "completedAt")
                if isinstance(name, str) and name and duration is not None:
                    job_durations.setdefault(name, []).append(duration)
    report = {
        "total": sum(counts.values()),
        "counts": counts,
        "elapsed_seconds": duration_statistics(durations),
    }
    if per_job:
        report["jobs"] = {name: duration_statistics(values)
                          for name, values in sorted(job_durations.items())}
    return report


def collect(repo, limit, *, per_job=False):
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
            if run.get("status") == "completed" and (
                run.get("conclusion") in FAILURES or (per_job and run.get("conclusion") == "success")
            ):
                if not isinstance(run.get("databaseId"), int):
                    raise QueryError("Unexpected GitHub run identifier.")
                data = gh_json([
                    "run", "view", str(run["databaseId"]), "--repo", repo, "--json", "jobs",
                ])
                if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
                    raise QueryError("Unexpected GitHub job response.")
                jobs = data["jobs"]
            entries.append((run, jobs))
        report[name] = summarize(entries, per_job=per_job)
    return report


def markdown_cell(value):
    safe = escape(" ".join(value.split()), quote=False)
    for char in "\\|`*_~[]":
        safe = safe.replace(char, "\\" + char)
    return safe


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
    if any("jobs" in report[name] for name in names):
        lines.extend([
            "",
            "## Per-job execution (minutes)",
            "",
            "| Stream | Job (as displayed in Actions) | Sample | p50 | p95 |",
            "| --- | --- | ---: | ---: | ---: |",
        ])
        for name in names:
            for job_name, timing in sorted(report[name].get("jobs", {}).items(),
                                           key=lambda item: (-item[1]["p95"], item[0])):
                lines.append(
                    f"| {name} | {markdown_cell(job_name)} | {timing['sample']} | "
                    f"{timing['p50'] / 60:.2f} | {timing['p95'] / 60:.2f} |"
                )
        lines.extend([
            "",
            "Job times = start to completion; excludes runner queue, skipped or cancelled jobs ",
            "and invalid/missing timestamps. Parallel job times are not additive.",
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
    parser.add_argument("--per-job", action="store_true",
                        help="include job p50/p95; queries each successful/failed completed run")
    parser.add_argument("--json", action="store_true", help="machine-readable output (elapsed seconds)")
    args = parser.parse_args()
    try:
        report = collect(args.repo, args.limit, per_job=args.per_job)
    except QueryError as error:
        print(str(error), file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2) if args.json else render_report(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
