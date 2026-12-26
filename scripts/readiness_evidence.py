#!/usr/bin/env python3
"""Validate operator attestations against release manifests; never authorize or deploy."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re

REQUIRED = (
    "full_release_tests", "n_minus_one", "staging_deployed", "staging_identity_assets",
    "protected_smoke", "browser_google_login", "browser_email_login", "verification_delivery",
    "password_reset_delivery", "owner_mfa", "role_negatives", "deletion_recovery",
    "session_revocation", "backup_restore", "production_identity_preflight",
    "least_privilege_clients", "retention_approval", "production_flags_review", "capacity_gate",
)
APP_ONLY_REQUIRED = (
    "full_release_tests", "n_minus_one", "staging_deployed",
    "protected_smoke", "backup_restore", "capacity_gate",
)
EXISTING_OIDC_APP_REQUIRED = APP_ONLY_REQUIRED + ("browser_google_login", "production_identity_preflight")
SCOPES = {
    "full-identity": REQUIRED,
    "app-only": APP_ONLY_REQUIRED,
    "existing-oidc-app": EXISTING_OIDC_APP_REQUIRED,
}
REVISION = re.compile(r"[0-9a-f]{40}")
HASH = re.compile(r"[0-9a-f]{64}")
LINK = re.compile(r"https://github\.com/NeloBorcram/Jausi/(?:actions/runs|issues|pull)/[1-9][0-9]*(?:#[A-Za-z0-9_-]+)?")


def source_revision(run, expected_id):
    if (type(run) is not dict or type(expected_id) is not int or expected_id <= 0
            or type(run.get("id")) is not int or run["id"] != expected_id
            or run.get("event") != "workflow_dispatch" or run.get("head_branch") != "main"
            or run.get("status") != "completed" or run.get("conclusion") != "success"
            or run.get("path") != ".github/workflows/app-ci.yml"
            or run.get("repository", {}).get("full_name") != "NeloBorcram/Jausi"
            or not REVISION.fullmatch(str(run.get("head_sha", "")))):
        raise ValueError("Not a successful manual main release")
    return run["head_sha"]


def blockers(report, revision, production_revision, app_sha256, identity_assets_sha256, now=None,
             *, scope="full-identity"):
    now = now or datetime.now(timezone.utc)
    if scope not in SCOPES:
        return ["invalid_scope"]
    required = SCOPES[scope]
    expected = {"revision": revision, "production_revision": production_revision,
                "app_sha256": app_sha256, "identity_assets_sha256": identity_assets_sha256}
    if not isinstance(report, dict):
        return ["invalid_report"]
    failed = []
    if type(report.get("schema_version")) is not int or report["schema_version"] != 1:
        failed.append("schema_version")
    for key, value in expected.items():
        pattern = REVISION if key.endswith("revision") else HASH
        if not isinstance(value, str) or not pattern.fullmatch(value) or report.get(key) != value:
            failed.append(key)
    checks = report.get("checks")
    if not isinstance(checks, dict):
        return failed + list(required)
    if scope == "full-identity" and "owner_subject_exception" in checks:
        if "owner_mfa" in checks:
            failed.append("conflicting_owner_evidence")
        required = tuple("owner_subject_exception" if key == "owner_mfa" else key
                         for key in required)
    for key in required:
        row = checks.get(key)
        try:
            if (not isinstance(row, dict) or row.get("passed") is not True
                    or row.get("revision") != revision or not LINK.fullmatch(row.get("evidence_url", ""))):
                raise ValueError()
            recorded = datetime.fromisoformat(row["recorded_at"].replace("Z", "+00:00"))
            if recorded.tzinfo is None or not timedelta(0) <= now - recorded <= timedelta(hours=72):
                raise ValueError()
        except (ValueError, TypeError, KeyError, AttributeError):
            failed.append(key)
    return failed


def read_json(path):
    if path.stat().st_size > 1024 * 1024:
        raise ValueError("Evidence size limit exceeded")
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Duplicate JSON field")
            result[key] = value
        return result
    return json.loads(path.read_text(), object_pairs_hook=unique)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("release_manifest", type=Path)
    parser.add_argument("identity_manifest", type=Path)
    parser.add_argument("--scope", choices=SCOPES, default="full-identity")
    args = parser.parse_args()
    try:
        release = read_json(args.release_manifest)
        identity = read_json(args.identity_manifest)
        report = read_json(args.report)
        if identity["revision"] != release["revision"] or release.get("identity_assets_sha256") != identity["sha256"]:
            raise ValueError("Identity assets do not match release")
        missing = blockers(report, release["revision"], release["compatibility_base"],
                           release["sha256"], identity["sha256"], scope=args.scope)
    except (ValueError, OSError, TypeError, KeyError):
        missing = ["invalid_evidence_or_manifests"]
    print(json.dumps({"status": "BLOCKED" if missing else "READY_FOR_HUMAN_REVIEW",
                      "scope": args.scope, "blockers": missing}))
    if missing:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
