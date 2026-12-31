#!/usr/bin/env python3
"""Render a release-run overview from Actions job results, without network or secrets."""
import json
import os
import re
from pathlib import Path
from release_artifact import build_revision


LABELS = {
    "changes": "Change detection",
    "repository-checks": "Repository / contracts / workflow checks",
    "identity-integration": "Real Keycloak writer integration",
    "frontend": "Frontend checks",
    "backend": "Backend checks",
    "keyboard-focus": "Keyboard and browser fixture checks",
    "build": "Checksummed release artifact",
    "e2e": "Browser integration tests",
    "compatibility": "N-1 database and API",
    "quality-gate": "Quality gate",
    "staging": "Deploy staging",
    "staging-acceptance": "Staging public acceptance",
    "staging-protected-acceptance": "Staging protected acceptance",
}
OUTCOMES = {
    "success": "✅ Passed", "failure": "❌ Failed",
    "cancelled": "⏹ Cancelled", "skipped": "➖ Skipped", "": "❔ Unknown",
}


def render(results, *, event, revision, version, repository, run_id,
           staging_requested, full_browser_suite):
    if (event not in ("pull_request", "push", "workflow_dispatch")
            or not re.fullmatch(r"[a-f0-9]{40}", revision)
            or not re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:\.(0|[1-9][0-9]*))?", version)
            or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository)
            or not re.fullmatch(r"[0-9]+", run_id)):
        raise ValueError("Invalid run metadata")
    def outcome(job):
        value = results.get(job, {}).get("result", "")
        return value if value in OUTCOMES else ""
    mode = {"pull_request": "Pull request", "push": "Main integration",
            "workflow_dispatch": "Manual release"}[event]
    release = event == "workflow_dispatch"
    browser = ("Full browser suite" if full_browser_suite else "Essential browser smoke")
    lines = [
        f"# Jausi {version} · {mode}", "",
        f"Revision: `{revision}`", "",
        f"[Open pipeline](https://github.com/{repository}/actions/runs/{run_id})",
        "", f"Browser validation: **{browser if release else 'Changed-part checks'}**.", "",
        "| Stage | Result |", "| --- | --- |",
    ]
    for job, label in LABELS.items():
        lines.append(f"| {label} | {OUTCOMES[outcome(job)]} |")
    # Include any future jobs without exposing arbitrary names or output text.
    for job in sorted(set(results) - set(LABELS)):
        if re.fullmatch(r"[a-z0-9-]+", job):
            lines.append(f"| {job} | {OUTCOMES[outcome(job)]} |")
    lines += ["", "## Delivery"]
    if not release or not staging_requested:
        lines.append("No staging deployment requested.")
    elif all(outcome(job) == "success" for job in
             ("quality-gate", "staging", "staging-acceptance")):
        lines += ["Staging public checks passed. [Open staging](https://app-staging.jausi.at)."]
        if outcome("staging-protected-acceptance") == "success":
            lines.append("Protected boundary checks passed; functional acceptance still requires evidence.")
        else:
            lines.append("Protected and functional acceptance still require evidence.")
    else:
        lines.append("Staging release not verified; inspect failed or skipped jobs.")
    lines += ["Production: separate owner decision required.",
              f"[Production readiness](https://github.com/{repository}/actions/workflows/release-readiness.yml)",
              f"[Promotion / rollback](https://github.com/{repository}/actions/workflows/netcup-deploy.yml)",
              "", "This overview reports job outcomes, not live production health."]
    return "\n".join(lines) + "\n"


def main():
    report = render(
        json.loads(os.environ["PIPELINE_RESULTS"]),
        event=os.environ["GITHUB_EVENT_NAME"],
        revision=os.environ["GITHUB_SHA"],
        version=f'{Path("VERSION").read_text().strip()}.{build_revision(os.environ["GITHUB_SHA"])}',
        repository=os.environ["GITHUB_REPOSITORY"],
        run_id=os.environ["GITHUB_RUN_ID"],
        staging_requested=os.environ.get("STAGING_REQUESTED") == "true",
        full_browser_suite=os.environ.get("FULL_BROWSER_SUITE") == "true",
    )
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as file:
        file.write(report)


if __name__ == "__main__":
    main()
