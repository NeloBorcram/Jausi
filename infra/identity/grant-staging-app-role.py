#!/usr/bin/env python3
"""Grant only the existing Jausi OWNER client role, privately in staging.

Run after reviewing the proposed role policy and MFA acceptance. Does not
create roles, change identity configuration or activate the app console.
"""
import fcntl
import getpass
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from datetime import datetime, timezone

CONTAINER = "jausi-staging-identity-staging-keycloak-1"
DATABASE = "jausi-staging-identity-identity-db-1"
PROJECT = "jausi-staging-identity"
REALM = "http://127.0.0.1:8080/admin/realms/jausi"
CONFIG = "/tmp/jausi-kcadm/config"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
DOCKER_ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}
SIBLINGS = Path(__file__).resolve().parent
RELEASE_LOCK = "/run/lock/jausi-release.lock"
ROLE = "OWNER"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def one_record(records, reason):
    require(isinstance(records, list) and len(records) == 1
            and isinstance(records[0], dict), reason)
    return records[0]


def valid_id(value):
    return isinstance(value, str) and UUID.fullmatch(value) is not None


def role_ids(records, client_id):
    require(isinstance(records, list), "Invalid client mappings")
    ids = set()
    for entry in records:
        require(isinstance(entry, dict) and valid_id(entry.get("id"))
                and entry.get("clientRole") is True
                and entry.get("containerId") == client_id,
                "Invalid client mapping")
        require(entry["id"] not in ids, "Duplicate client mapping")
        ids.add(entry["id"])
    return ids


def grant_role(project, email, role, read, write):
    """Domain operation on the explicitly selected client, never realm roles."""
    require(project == PROJECT and role == ROLE, "Not a staging OWNER grant")
    require(isinstance(email, str) and 0 < len(email) <= 254
            and email == email.strip() and "@" in email
            and not any(ord(ch) < 33 or ord(ch) == 127 for ch in email),
            "Invalid account address")
    account = one_record(
        read("users", "-q", "email=" + email, "-q", "exact=true", "-q", "max=2"),
        "Expected exactly one account")
    require(account.get("email") == email and account.get("emailVerified") is True
            and account.get("enabled") is True and valid_id(account.get("id"))
            and not account.get("serviceAccountClientId")
            and not account.get("federationLink"),
            "Expected an enabled, confirmed, local account")
    client = one_record(read("clients", "-q", "clientId=jausi"),
                        "Expected one Jausi client")
    require(client.get("clientId") == "jausi" and valid_id(client.get("id")),
            "Unexpected Jausi client")
    client_id = client["id"]
    mapping = one_record(read(f"clients/{client_id}/roles", "-q", "search=" + ROLE),
                         "Expected existing OWNER client role")
    require(mapping.get("name") == ROLE and valid_id(mapping.get("id"))
            and mapping.get("clientRole") is True
            and mapping.get("containerId") == client_id
            and mapping.get("composite") is False,
            "Unexpected OWNER role definition")
    resource = f'users/{account["id"]}/role-mappings/clients/{client_id}'
    existing = read(resource)
    before = role_ids(existing, client_id)
    representation = {key: mapping[key] for key in
                      ("id", "name", "clientRole", "containerId", "composite")}

    def matches(records):
        return any(all(entry.get(key) == value for key, value in representation.items())
                   for entry in records)

    if mapping["id"] in before:
        require(matches(existing), "Unexpected existing OWNER role representation")
        return False

    # https://www.keycloak.org/docs-api/latest/rest-api/
    # Add a single existing client role, not a realm role or composite role.
    write(resource, [representation])
    confirmed = read(resource)
    after = role_ids(confirmed, client_id)
    require(after == before | {mapping["id"]} and matches(confirmed),
            "Unexpected post-write mappings; inspect privately before retrying")
    return True


def docker_output(args):
    return subprocess.check_output(
        args, text=True, env=DOCKER_ENV, stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL, timeout=30)


def project(container):
    return docker_output(["docker", "inspect", "-f",
                          '{{index .Config.Labels "com.docker.compose.project"}}',
                          container]).strip()


def read(path="", *args):
    suffix = "/" + path.lstrip("/") if path else ""
    return json.loads(docker_output(
        ADMIN + ["get", REALM + suffix, *args, "--config", CONFIG]))


def module(filename):
    spec = importlib.util.spec_from_file_location(filename.removesuffix(".py"),
                                                  SIBLINGS / filename)
    imported = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(imported)
    return imported


def check_mfa_policy():
    # Reuse the read-only screening helpers under this command's release lock;
    # invoking their main() would attempt to acquire the same lock again.
    checker = module("check-staging-privileged-mfa.py")
    checker.read = read
    policy = json.loads((SIBLINGS / "privileged-mfa-policy.json").read_text())
    realm = read()
    require(realm.get("realm") == "jausi" and realm.get("verifyEmail") is True,
            "Unexpected realm or disabled email verification")
    clients = read("clients", "-q", "clientId=jausi")
    client = one_record(clients, "Expected one Jausi client")
    require(client.get("clientId") == "jausi" and valid_id(client.get("id"))
            and client.get("directAccessGrantsEnabled") is False
            and client.get("implicitFlowEnabled") is False, "Unsafe client grants")
    keycloak = policy["keycloak"]
    checker.mappers(client, keycloak)
    flows = read("authentication/flows")
    override = client.get("authenticationFlowBindingOverrides", {}).get("browser")
    browser = realm["browserFlow"]
    if override:
        flow = one_record([f for f in flows if f.get("id") == override],
                          "Unknown client browser flow override")
        browser = flow["alias"]
    checker.flow_checks(browser, keycloak)
    google = read("identity-provider/instances/google")
    require(google.get("enabled") is True and google.get("trustEmail") is False
            and google.get("storeToken") is False
            and bool(google.get("postBrokerLoginFlowAlias")),
            "Unsafe Google broker configuration")
    checker.flow_checks(google["postBrokerLoginFlowAlias"], keycloak)


def main():
    require(os.geteuid() == 0 and sys.stdin.isatty() and sys.stderr.isatty()
            and bool(os.environ.get("SSH_CONNECTION")),
            "Run as root in an interactive private SSH terminal")
    os.umask(0o077)
    lock_fd = os.open(RELEASE_LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(lock_fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == 0
                and info.st_mode & 0o022 == 0, "Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        staging = project(CONTAINER)
        require(staging == PROJECT and project(DATABASE) == PROJECT,
                "Not the staging identity stack")
        check_mfa_policy()
        email = getpass.getpass("Exact verified staging account email (not echoed): ")
        require(input("Type GRANT OWNER after independent MFA acceptance and review: ")
                == "GRANT OWNER", "Cancelled")

        def write(resource, roles):
            # This guard is deliberately limited to local OTP enrolment; it is
            # not evidence of an actual signed fresh-MFA token.
            user_path = resource.split("/role-mappings/", 1)[0]
            credentials = read(user_path + "/credentials")
            require(isinstance(credentials, list) and any(
                isinstance(c, dict) and c.get("type") == "otp" for c in credentials),
                "Target has no local OTP credential")
            backup = module("backup.py")
            identity_dir, container = backup.ENVIRONMENTS["staging"]
            require(container == DATABASE, "Unexpected backup destination")
            backup.backup(identity_dir, container, datetime.now(timezone.utc))
            # The backup can take time; recheck the selected identity just
            # before writing, without resolving the email to a different ID.
            selected = read(user_path)
            require(isinstance(selected, dict) and selected.get("id") == user_path.split("/")[1]
                    and selected.get("email") == email and selected.get("emailVerified") is True
                    and selected.get("enabled") is True and not selected.get("serviceAccountClientId")
                    and not selected.get("federationLink"),
                    "Selected identity changed during preparation")
            current_role = read("clients/" + roles[0]["containerId"] + "/roles/" + ROLE)
            require(isinstance(current_role, dict) and all(
                    current_role.get(key) == value for key, value in roles[0].items()),
                    "Selected role changed during preparation")
            subprocess.run(
                ADMIN + ["create", REALM + "/" + resource, "-f", "-", "--config", CONFIG],
                text=True, input=json.dumps(roles), env=DOCKER_ENV,
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                timeout=30)

        changed = grant_role(staging, email, ROLE, read, write)
        print("Staging OWNER client mapping verified." if changed else
              "Staging OWNER client mapping already present.")
        print("No app flags changed. Independent signed-token and authorization tests remain required.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, subprocess.SubprocessError):
        sys.exit("Staging role grant stopped; verify local state and prerequisites before any retry.")
