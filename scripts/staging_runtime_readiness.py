#!/usr/bin/env python3
"""Read fixed staging container configuration; emit checks without private values."""
import fcntl
import json
import os
import re
import stat
import subprocess
import sys


APP = "jausi-staging-staging-app-1"
IDENTITY = "jausi-staging-identity-staging-keycloak-1"
SETTINGS = {
    "SPRING_PROFILES_ACTIVE": "identity",
    "OIDC_ISSUER_URI": "https://auth-staging.jausi.at/realms/jausi",
    "OIDC_CLIENT_ID": "jausi",
    "OIDC_REDIRECT_URI": "https://app-staging.jausi.at/login/oauth2/code/keycloak",
    "JAUSI_IDENTITY_LIVE_SESSION_SOURCE_ENABLED": "true",
    "JAUSI_IDENTITY_LIVE_ROLE_SOURCE_ENABLED": "true",
    "JAUSI_IDENTITY_STRICT_SESSION_VALIDATION": "true",
    "JAUSI_IDENTITY_BACKCHANNEL_LOGOUT_ENABLED": "true",
    "JAUSI_PROFILE_ENABLED": "true",
    "JAUSI_ADMIN_CONSOLE_ENABLED": "true",
    "JAUSI_ADMIN_USERS_ENABLED": "true",
    "JAUSI_ADMIN_AUDIT_ENABLED": "true",
    "JAUSI_ADMIN_OPERATIONS_ENABLED": "true",
    "JAUSI_ADMIN_ACTIONS_ENABLED": "true",
    "JAUSI_ADMIN_ACTIONS_APPROVED": "true",
    "JAUSI_ADMIN_ACTIONS_RETENTION_APPROVED": "true",
    "JAUSI_ADMIN_ACTIONS_SUPPORT_GATEWAY_ENABLED": "true",
    "JAUSI_ADMIN_ACTIONS_ENVIRONMENT": "STAGING",
    "JAUSI_ADMIN_ACTIONS_PROTECTED_STAGING": "true",
    "JAUSI_ADMIN_ROLES_ENABLED": "true",
    "JAUSI_ADMIN_ROLES_APPROVED": "true",
    "JAUSI_ADMIN_ROLES_RETENTION_APPROVED": "true",
    "JAUSI_DEPLOYMENT_ENVIRONMENT": "STAGING",
    "JAUSI_DEPLOYMENT_PROTECTED_STAGING": "true",
    "JAUSI_IDENTITY_DELETION_ENABLED": "true",
    "JAUSI_IDENTITY_DELETION_APPROVED": "true",
    "JAUSI_IDENTITY_DELETION_RETENTION_APPROVED": "true",
    "JAUSI_IDENTITY_DELETION_RECOVERY_APPROVED": "true",
    "JAUSI_FEATURES_KILL_SWITCH": "false",
    "JAUSI_FEATURES_RULES": "developer-preview=ALL",
    "JAUSI_FEATURES_CONTROLS_ENABLED": "true",
    "JAUSI_FEATURES_CONTROLS_ENVIRONMENT": "STAGING",
    "JAUSI_FEATURES_CONTROLS_PROTECTED_STAGING": "true",
    "JAUSI_FEATURES_CONTROLS_DEVELOPER_PREVIEW_EXPOSURE_APPROVED": "true",
    "JAUSI_FEATURES_CONTROLS_DEVELOPER_PREVIEW_SECURITY_APPROVED": "true",
    "JAUSI_FEATURES_CONTROLS_DEVELOPER_PREVIEW_PRIVACY_APPROVED": "true",
    "JAUSI_FEATURES_CONTROLS_DEVELOPER_PREVIEW_VISIBILITY": "VISIBLE_TOGGLEABLE",
}
SECRETS = ("OIDC_CLIENT_SECRET", "JAUSI_IDENTITY_SESSION_CLIENT_SECRET",
           "JAUSI_ADMIN_ACTIONS_SUPPORT_CLIENT_SECRET", "JAUSI_ADMIN_ROLES_CLIENT_SECRET",
           "JAUSI_IDENTITY_DELETION_CLIENT_SECRET")
UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def environment(container):
    rows = container["Config"]["Env"]
    if not isinstance(rows, list) or len(rows) > 1024:
        raise ValueError("Invalid container environment")
    values = {}
    for row in rows:
        if not isinstance(row, str) or "=" not in row:
            raise ValueError("Invalid environment entry")
        key, value = row.split("=", 1)
        if key in values:
            raise ValueError("Duplicate environment entry")
        values[key] = value
    return values


def evaluate(app, identity):
    values = environment(app)
    identity_values = environment(identity)
    checks = []

    def check(name, passed):
        checks.append({"name": name, "passed": bool(passed)})

    for prefix, container, project, service, network in (
            ("app", app, "jausi-staging", "staging-app", "jausi-staging_database"),
            ("identity", identity, "jausi-staging-identity", "staging-keycloak",
             "jausi-staging-identity_identity-database")):
        labels = container["Config"]["Labels"]
        check(prefix + ":staging_project", labels.get("com.docker.compose.project") == project
              and labels.get("com.docker.compose.service") == service)
        check(prefix + ":running", container["State"].get("Running") is True)
        check(prefix + ":no_host_ports", container["HostConfig"].get("PortBindings") in (None, {}))
        check(prefix + ":isolated_networks", set(container["NetworkSettings"]["Networks"])
              == {"jausi-staging-edge", network})

    for key, expected in SETTINGS.items():
        check(key, values.get(key) == expected)
    check("identity:staging_hostname", identity_values.get("KC_HOSTNAME") == "https://auth-staging.jausi.at")
    check("identity:private_database", identity_values.get("KC_DB_URL") == "jdbc:postgresql://identity-db:5432/identity")
    # These are approvals to obtain, never inferred from deploying or auditing the application.
    for key in ("JAUSI_ADMIN_ACTIONS_PRODUCTION_APPROVED", "JAUSI_IDENTITY_DELETION_PRODUCTION_APPROVED",
                "JAUSI_FEATURES_CONTROLS_PRODUCTION_APPROVED"):
        check(key + ":inactive", values.get(key, "false") == "false")
    secret_values = [values.get(key, "") for key in SECRETS]
    check("private_clients:separate_credentials", all(
        0 < len(value) <= 4096 and value.strip() and not any(ord(char) < 32 or ord(char) == 127 for char in value)
        for value in secret_values) and len(set(secret_values)) == len(SECRETS))
    reader = values.get("JAUSI_IDENTITY_SESSION_CLIENT_ID", "")
    check("private_clients:reader_identity", re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", reader) is not None
          and reader not in {"jausi", "jausi-admin-support", "jausi-admin-roles", "jausi-account-deletion"})
    check("private_clients:application_binding", UUID.fullmatch(
        values.get("JAUSI_IDENTITY_APPLICATION_CLIENT_UUID", "")) is not None)
    return checks


def inspect(container):
    result = subprocess.run(["docker", "inspect", container], check=True, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, timeout=30,
                            env={"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                                 "HOME": "/root"}, stdin=subprocess.DEVNULL)
    if len(result.stdout) > 1024 * 1024:
        raise ValueError("Inspection limit exceeded")
    records = json.loads(result.stdout)
    if not isinstance(records, list) or len(records) != 1:
        raise ValueError("Ambiguous container")
    return records[0]


def main():
    if sys.argv[1:] or os.geteuid() != 0 or not os.environ.get("SSH_CONNECTION"):
        raise ValueError("Run without arguments as root in a private SSH session")
    os.umask(0o077)
    fd = os.open("/run/lock/jausi-release.lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise ValueError("Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        checks = evaluate(inspect(APP), inspect(IDENTITY))
    ready = all(row["passed"] for row in checks)
    print(json.dumps({"status": "CONFIGURATION_MATCHES" if ready else "CONFIGURATION_GAPS",
                      "checks": checks, "live_acceptance_executed": False,
                      "service_client_permissions_verified": False,
                      "identity_assets_verified": False, "changes_made": False}, indent=2))
    return 0 if ready else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
        sys.exit("Staging runtime configuration not verified; inspect privately. No values were published.")
