#!/usr/bin/env python3
"""Read only staging authentication diagnostics. Never emit raw container logs."""
import argparse
import json
import re
import subprocess
import sys

KEYCLOAK = "jausi-staging-identity-staging-keycloak-1"
APP = "jausi-staging-staging-app-1"
CONTAINERS = {
    KEYCLOAK: "jausi-staging-identity/staging-keycloak",
    APP: "jausi-staging/staging-app",
}
PATTERNS = {
    "invalid_client": r"\binvalid_client\b",
    "invalid_grant": r"\binvalid_grant\b",
    "identity_provider_login_failure": r"\bidentity_provider_login_failure\b",
    "identity_provider_error": r"\bidentity_provider_error\b",
    "email_exists": r"\bemail_exists\b",
    "federated_identity_account_exists": r"\bfederated_identity_account_exists\b",
    "mail_connect_failure": r"MailConnectException|Password based SMTP connect failed|KC-SERVICES0029",
    "network_timeout": r"SocketTimeoutException|Connect timed out",
    "ssl_failure": r"SSLHandshakeException|CertificateException|PKIX path building failed",
    "error_lines": r'(?:^|\s)(?:ERROR|FATAL)(?=\s|$)|"level"\s*:\s*"(?:error|fatal)"',
    "warning_lines": r'(?:^|\s)WARN(?:ING)?(?=\s|$)|"level"\s*:\s*"warn(?:ing)?"',
}
MATCHERS = {key: re.compile(value, re.IGNORECASE) for key, value in PATTERNS.items()}


def summarize(text: str) -> dict[str, int]:
    """Count matching lines; arbitrary fields, values and log messages are never returned."""
    counts = dict.fromkeys(MATCHERS, 0)
    for line in text.splitlines():
        for key, pattern in MATCHERS.items():
            if pattern.search(line):
                counts[key] += 1
    return counts


def read_container_logs(container: str, minutes: int) -> str:
    if container not in CONTAINERS or type(minutes) is not int or not 1 <= minutes <= 60:
        raise ValueError("Invalid staging container or time window")
    try:
        labels = subprocess.run(
            ["docker", "inspect", "--format",
             '{{index .Config.Labels "com.docker.compose.project"}}/{{index .Config.Labels "com.docker.compose.service"}}',
             container],
            capture_output=True, text=True, check=True, timeout=10,
        )
        if labels.stdout.strip() != CONTAINERS[container]:
            raise RuntimeError("Unexpected staging container labels")
        logs = subprocess.run(
            ["docker", "logs", "--since", f"{minutes}m", "--tail", "500", container],
            capture_output=True, text=True, check=True, timeout=20,
        )
        return logs.stdout + "\n" + logs.stderr
    except (OSError, UnicodeError, subprocess.SubprocessError):
        # Exception messages and process streams may themselves contain sensitive data.
        raise RuntimeError("Staging diagnostics unavailable") from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--minutes", type=int, default=15, choices=range(1, 61),
                        metavar="1..60")
    args = parser.parse_args()
    output = {"window_minutes": args.minutes, "tail_limit": 500, "counts": {}}
    failed = False
    for container in CONTAINERS:
        try:
            output["counts"][container] = summarize(read_container_logs(container, args.minutes))
        except RuntimeError:
            output["counts"][container] = {"status": "UNAVAILABLE"}
            failed = True
    print(json.dumps(output, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
