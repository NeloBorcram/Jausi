#!/usr/bin/env python3
"""Read-only, credential-safe HTTPS checks against the fixed Jausi staging endpoints."""
import argparse
import base64
from contextlib import closing
from dataclasses import dataclass
import http.client
import json
import os
import ssl
import sys
import re
from pathlib import Path
from datetime import datetime, timezone

APP_HOST = "app-staging.jausi.at"
AUTH_HOST = "auth-staging.jausi.at"
ISSUER = f"https://{AUTH_HOST}/realms/jausi"
BODY_LIMIT = 256 * 1024
APP_PATHS = ("/login", "/api/session", "/api/auth/permissions", "/api/admin/audit")
DISCOVERY = "/realms/jausi/.well-known/openid-configuration"
BROWSER_AUTH = "/realms/jausi/protocol/openid-connect/auth"
BROWSER_ROUTES = (
    BROWSER_AUTH,
    "/realms/jausi/protocol/openid-connect/logout",
    "/realms/jausi/login-actions/authenticate",
    "/realms/jausi/broker/google/login",
    "/realms/jausi/broker/google/endpoint",
)
BLOCKED_AUTH = ("/admin/", "/realms/master/.well-known/openid-configuration")
ALLOWED_PATHS = {
    APP_HOST: frozenset(("/actuator/health", *APP_PATHS)),
    AUTH_HOST: frozenset((DISCOVERY, *BROWSER_ROUTES, *BLOCKED_AUTH)),
}


@dataclass(frozen=True)
class Check:
    name: str
    passed: bool
    detail: str


def fetch_https(host, path, authorization=None):
    """GET exactly one allowlisted HTTPS endpoint, without redirects or proxy inheritance."""
    if host not in ALLOWED_PATHS or path not in ALLOWED_PATHS[host]:
        raise ValueError("Unexpected endpoint")
    if authorization is not None and (host != APP_HOST or path not in APP_PATHS):
        raise ValueError("Credential use outside protected app routes")
    headers = {"Accept": "application/json, text/html", "User-Agent": "Jausi-staging-smoke/1"}
    if authorization is not None:
        headers["Authorization"] = authorization
    with closing(http.client.HTTPSConnection(host, port=443, timeout=10,
                                    context=ssl.create_default_context())) as connection:
        connection.request("GET", path, headers=headers)
        response = connection.getresponse()
        body = response.read(BODY_LIMIT + 1)
        if len(body) > BODY_LIMIT:
            raise ValueError("Response exceeds limit")
        return response.status, body


def _matches_json(body, path, expected):
    try:
        value = json.loads(body)
    except (ValueError, UnicodeError, RecursionError):
        return False
    for field in path:
        if not isinstance(value, dict):
            return False
        value = value.get(field)
    return value == expected


def run_checks(fetch, credentials=None):
    checks = []

    def check(name, host, path, expected, json_field=None, authorization=None):
        try:
            status, body = fetch(host, path, authorization)
            if status != expected:
                # The response body, headers and exception text may contain private information.
                detail = f"HTTP {status}" if type(status) is int else "Unexpected response"
                checks.append(Check(name, False, detail))
            elif json_field is not None and not _matches_json(body, *json_field):
                checks.append(Check(name, False, "Unexpected JSON response"))
            else:
                checks.append(Check(name, True, f"HTTP {expected}"))
        except (OSError, RuntimeError, ValueError, http.client.HTTPException):
            checks.append(Check(name, False, "HTTPS request failed"))

    check("App health", APP_HOST, "/actuator/health", 200, (("status",), "UP"))
    for path in APP_PATHS:
        check(f"App proxy protects {path}", APP_HOST, path, 401)

    check("OIDC discovery issuer", AUTH_HOST, DISCOVERY, 200, (("issuer",), ISSUER))
    for path in BROWSER_ROUTES:
        check(f"Identity proxy protects {path}", AUTH_HOST, path, 401)
    for path in BLOCKED_AUTH:
        check(f"Identity blocks {path}", AUTH_HOST, path, 404)

    if credentials is not None:
        username, password = credentials
        if not username or not password or ":" in username:
            checks.append(Check("Staging HTTP Basic configuration", False, "Missing or invalid credential"))
            return checks
        authorization = "Basic " + base64.b64encode(f"{username}:{password}".encode()).decode("ascii")
        check("HTTP Basic grants app access", APP_HOST, "/login", 200, authorization=authorization)
        for path in APP_PATHS[1:]:
            check(f"App authorization denies {path}", APP_HOST, path, 401,
                  (("error", "code"), "UNAUTHENTICATED"), authorization)
    return checks


def report(checks, summary_path=None):
    lines = ["| Staging check | Result | Observation |", "| --- | --- | --- |"]
    for result in checks:
        status = "PASS" if result.passed else "FAIL"
        lines.append(f"| {result.name} | {status} | {result.detail} |")
    output = "\n".join(lines) + "\n"
    print(output, end="")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write("## Staging smoke check\n\n")
            summary.write(output)
            summary.write("\nNo authentication or account lifecycle flow was executed.\n")


def receipt(checks, revision, protected):
    if not isinstance(revision, str) or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("An exact release revision is required for evidence")
    return {"schema_version":1, "revision":revision,
            "recorded_at":datetime.now(timezone.utc).isoformat(),
            "passed":bool(checks) and all(check.passed for check in checks),
            "coverage":["public_boundaries"] + (["protected_app_authorization"] if protected else []),
            "account_flows_executed":False,
            "checks":[{"name":check.name,"passed":check.passed,"detail":check.detail} for check in checks]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--with-basic", action="store_true",
                        help="also check app authorization behind staging HTTP Basic protection")
    parser.add_argument("--json-report", type=Path, help="write a redacted boundary-check receipt")
    parser.add_argument("--revision", help="exact deployed revision from the verified release status")
    args = parser.parse_args()
    if args.json_report and (not args.revision or not re.fullmatch(r"[0-9a-f]{40}", args.revision)):
        parser.error("--json-report requires an exact --revision")
    credentials = None
    if args.with_basic:
        credentials = (os.environ.get("STAGING_SMOKE_HTTP_USER", ""),
                       os.environ.get("STAGING_SMOKE_HTTP_PASSWORD", ""))
    checks = run_checks(fetch_https, credentials)
    report(checks, os.environ.get("GITHUB_STEP_SUMMARY"))
    if args.json_report:
        args.json_report.write_text(json.dumps(receipt(checks, args.revision, args.with_basic), indent=2) + "\n")
    return 0 if all(check.passed for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main())
