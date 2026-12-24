#!/usr/bin/python3 -I
"""Restricted VPS operations endpoint; never interpret remote input as a command."""
import json
import os
import re
import signal
import subprocess
import sys

LIB = "/usr/local/lib/jausi-operations"
ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}
COMMANDS = frozenset({"status", "diagnostics", "backup-staging"})
PRODUCTION = re.compile(r"Production: ([0-9a-f]{40}|legacy) ([0-9a-f]{64})")
STAGING = re.compile(r"Staging: ([0-9a-f]{40}) ([0-9a-f]{64})")
CONTAINERS = {"jausi-staging-identity-staging-keycloak-1", "jausi-staging-staging-app-1"}
COUNTS = {"invalid_client", "invalid_grant", "identity_provider_login_failure", "identity_provider_error",
          "email_exists", "federated_identity_account_exists", "mail_connect_failure", "network_timeout",
          "ssl_failure", "error_lines", "warning_lines"}


def request(stream):
    value = stream.readline(64)
    if not value.endswith(b"\n"):
        raise ValueError("Invalid request")
    action = value[:-1].decode("ascii")
    if action not in COMMANDS:
        raise ValueError("Unknown operation")
    return action


def run_checked(argv, input_text=None):
    options = {"input": input_text} if input_text is not None else {"stdin": subprocess.DEVNULL}
    result = subprocess.run(argv, **options, capture_output=True, text=True, check=True,
                            cwd="/", env=ENV, timeout=1500)
    return result.stdout


def status(run):
    lines = run(["/usr/local/sbin/jausi-release", "production"], input_text="status\n").splitlines()
    if len(lines) != 2 or not (production := PRODUCTION.fullmatch(lines[0])):
        raise ValueError("Invalid release status")
    staged = STAGING.fullmatch(lines[1])
    if not staged and lines[1] != "Staging: no verified candidate":
        raise ValueError("Invalid staging status")
    return {"production_revision": production[1], "production_sha256": production[2],
            "staging_revision": staged[1] if staged else None,
            "staging_sha256": staged[2] if staged else None}


def diagnostics(run):
    output = json.loads(run(["/usr/bin/python3", "-I", f"{LIB}/staging_auth_diagnostics.py", "--minutes", "60"]))
    if (not isinstance(output, dict) or set(output) != {"window_minutes", "tail_limit", "counts"}
            or output["window_minutes"] != 60 or output["tail_limit"] != 500
            or not isinstance(output["counts"], dict) or set(output["counts"]) != CONTAINERS):
        raise ValueError("Unexpected diagnostics")
    for counts in output["counts"].values():
        if (not isinstance(counts, dict) or set(counts) != COUNTS
                or any(type(value) is not int or not 0 <= value <= 1000 for value in counts.values())):
            raise ValueError("Unexpected diagnostics counts")
    return output


def execute(action, run=run_checked):
    if action == "status":
        return status(run)
    if action == "diagnostics":
        return diagnostics(run)
    if action == "backup-staging":
        # The app helper does not take the release lock itself. The Identity CLI does.
        run(["/usr/bin/flock", "-w", "180", "/run/lock/jausi-release.lock", "/usr/bin/env",
             "JAUSI_DIRECTORY=/opt/jausi-staging", "/usr/local/sbin/jausi-backup"])
        run(["/usr/bin/python3", "-I", f"{LIB}/backup.py", "staging"])
        return {"staging_app_backup": "verified", "staging_identity_backup": "verified"}
    raise ValueError("Unknown operation")


def main():
    if os.geteuid() != 0 or len(sys.argv) != 1:
        return 2
    os.umask(0o077)
    try:
        signal.alarm(20)
        action = request(sys.stdin.buffer)
        signal.alarm(0)
        print(json.dumps(execute(action), sort_keys=True))
    except (OSError, ValueError, UnicodeError, subprocess.SubprocessError):
        # Never forward child stdout/stderr or untrusted exception details to Actions.
        print("Operations command failed; inspect privately if necessary.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
