#!/usr/bin/env python3
"""Create a pending, non-administrative local account in the staging master realm."""
import fcntl
import getpass
import json
import os
import re
import subprocess
import sys

CONTAINER = "jausi-staging-identity-staging-keycloak-1"
CONFIG = "/tmp/jausi-kcadm/config"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
BASE = "http://127.0.0.1:8080/admin/realms/master"
USERNAME = "jausi-staging-owner"


def get(path="", *args):
    return json.loads(subprocess.check_output(
        ADMIN + ["get", BASE + path, *args, "--config", CONFIG],
        text=True, stderr=subprocess.DEVNULL,
    ))


def verify_default_roles():
    realm = get()
    if (realm.get("realm") != "master"
            or realm.get("registrationAllowed") is not False
            or realm.get("resetPasswordAllowed") is not False
            or get("/identity-provider/instances")):
        raise RuntimeError("Unexpected master realm access configuration")
    default = realm["defaultRole"]
    if default.get("name") != "default-roles-master":
        raise RuntimeError("Unexpected default role")
    # Reject anything except normal account self-service and protocol defaults.
    account_clients = get("/clients", "-q", "clientId=account")
    if len(account_clients) != 1 or account_clients[0]["clientId"] != "account":
        raise RuntimeError("Expected built-in account client")
    account_id = account_clients[0]["id"]
    pending = get("/roles-by-id/" + default["id"] + "/composites")
    seen = set()
    while pending:
        role = pending.pop()
        if role["id"] in seen:
            continue
        seen.add(role["id"])
        allowed = (
            (role.get("clientRole") is False
             and role["name"] in {"offline_access", "uma_authorization"})
            or (role.get("clientRole") is True
                and role.get("containerId") == account_id
                and role["name"] in {"manage-account", "manage-account-links", "view-profile"})
        )
        if not allowed:
            raise RuntimeError("Unexpected effective default role; refusing account creation")
        if role.get("composite"):
            pending.extend(get("/roles-by-id/" + role["id"] + "/composites"))


def users():
    return get("/users", "-q", "username=" + USERNAME, "-q", "exact=true")


def main():
    if os.geteuid() != 0 or not sys.stdin.isatty():
        raise SystemExit("Run as root in an interactive SSH terminal")
    with open("/run/lock/jausi-release.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        project = subprocess.check_output(
            ["docker", "inspect", "-f",
             '{{index .Config.Labels "com.docker.compose.project"}}', CONTAINER],
            text=True,
        ).strip()
        if project != "jausi-staging-identity":
            raise RuntimeError("Not the staging identity stack")
        verify_default_roles()
        if users():
            raise RuntimeError("Owner account already exists; refusing overwrite")
        password = getpass.getpass("Unique staging owner password from vault: ")
        if (not re.fullmatch(r"[A-Za-z0-9._!@#$%^&*+=-]{32,128}", password)
                or password != getpass.getpass("Repeat password: ")):
            raise RuntimeError("Invalid or mismatched password")
        payload = {
            "username": USERNAME, "enabled": True,
            "requiredActions": ["CONFIGURE_TOTP"],
            "credentials": [{"type": "password", "value": password, "temporary": False}],
        }
        subprocess.run(
            ADMIN + ["create", BASE + "/users", "-f", "-", "--config", CONFIG],
            input=json.dumps(payload), text=True, check=True,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        created = users()
        if (len(created) != 1 or created[0]["username"] != USERNAME
                or created[0].get("enabled") is not True
                or "CONFIGURE_TOTP" not in created[0].get("requiredActions", [])
                or created[0].get("federationLink")):
            raise RuntimeError("Unexpected account state; inspect before proceeding")
        print("Pending local owner created. No admin grant. Bootstrap remains unchanged.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.SubprocessError, KeyError, OSError, ValueError):
        sys.exit("Owner preparation stopped; inspect staging state locally before retrying.")
