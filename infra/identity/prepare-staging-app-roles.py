#!/usr/bin/env python3
"""Prepare independent Jausi client roles privately in staging, without grants."""
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from datetime import datetime, timezone

PROJECT = "jausi-staging-identity"
CONTAINER = PROJECT + "-staging-keycloak-1"
DATABASE = PROJECT + "-identity-db-1"
CONFIG = "/tmp/jausi-kcadm/config"
BASE = "http://127.0.0.1:8080/admin/realms/jausi"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
DOCKER_ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}
LOCK = "/run/lock/jausi-release.lock"
NAMES = ("USER", "OWNER", "ADMIN", "MODERATOR", "DEV")
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def valid_id(value):
    return isinstance(value, str) and UUID.fullmatch(value) is not None


def known_roles(records, client_id):
    require(isinstance(records, list) and len(records) < 1000, "Unbounded role list")
    known = {}
    for role in records:
        require(isinstance(role, dict) and isinstance(role.get("name"), str),
                "Malformed client role")
        name = role["name"]
        if name not in NAMES:
            continue
        require(name not in known and valid_id(role.get("id"))
                and role.get("clientRole") is True and role.get("composite") is False
                and role.get("containerId") == client_id,
                "Unsafe or ambiguous existing app role")
        known[name] = role["id"]
    require(len(set(known.values())) == len(known), "Duplicate app role identity")
    return known


def prepare_roles(project, read, write):
    require(project == PROJECT, "Not the staging identity stack")
    clients = read("clients", "-q", "clientId=jausi", "-q", "max=2")
    require(isinstance(clients, list) and len(clients) == 1
            and isinstance(clients[0], dict) and clients[0].get("clientId") == "jausi"
            and valid_id(clients[0].get("id")), "Expected one Jausi client")
    client_id = clients[0]["id"]
    resource = f"clients/{client_id}/roles"
    existing = known_roles(read(resource, "-q", "max=1000"), client_id)
    created = []
    for name in NAMES:
        if name in existing:
            continue
        # https://www.keycloak.org/docs-api/latest/rest-api/
        # Only a client role definition; no realm role or user/group mapping.
        write(resource, {"name": name, "composite": False, "clientRole": True})
        confirmed = known_roles(read(resource, "-q", "max=1000"), client_id)
        require(name in confirmed and all(confirmed.get(k) == v for k, v in existing.items()),
                "Role creation not confirmed; inspect state before retrying")
        existing = confirmed
        created.append(name)
    return created


def output(args):
    return subprocess.check_output(args, text=True, env=DOCKER_ENV,
                                   stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, timeout=30)


def project(container):
    return output(["docker", "inspect", "-f",
                   '{{index .Config.Labels "com.docker.compose.project"}}', container]).strip()


def read(path="", *args):
    suffix = "/" + path if path else ""
    return json.loads(output(ADMIN + ["get", BASE + suffix, *args, "--config", CONFIG]))


def backup_staging():
    filename = Path(__file__).with_name("backup.py")
    spec = importlib.util.spec_from_file_location("backup", filename)
    backup = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(backup)
    identity_dir, container = backup.ENVIRONMENTS["staging"]
    require(container == DATABASE, "Unexpected backup destination")
    backup.backup(identity_dir, container, datetime.now(timezone.utc))


def main():
    require(os.geteuid() == 0 and sys.stdin.isatty() and sys.stderr.isatty()
            and bool(os.environ.get("SSH_CONNECTION")),
            "Run as root in an interactive private SSH terminal")
    os.umask(0o077)
    fd = os.open(LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == 0
                and info.st_mode & 0o022 == 0, "Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        staging = project(CONTAINER)
        require(staging == PROJECT and project(DATABASE) == PROJECT,
                "Not the staging identity stack")
        realm = read()
        require(realm.get("realm") == "jausi" and realm.get("verifyEmail") is True,
                "Unexpected realm or disabled verification")
        require(input("Type PREPARE STAGING ROLES to create missing unassigned client roles: ")
                == "PREPARE STAGING ROLES", "Cancelled")
        backed_up = False

        def write(resource, representation):
            nonlocal backed_up
            if not backed_up:
                backup_staging()
                backed_up = True
            subprocess.run(ADMIN + ["create", BASE + "/" + resource, "-f", "-", "--config", CONFIG],
                           input=json.dumps(representation), text=True, env=DOCKER_ENV,
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=30)

        created = prepare_roles(staging, read, write)
        print("Staging client role definitions verified; created: " + str(len(created)))
        print("No accounts, groups, default mappings, claim mappers or app flags changed.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, subprocess.SubprocessError):
        sys.exit("Staging role preparation stopped; inspect privately before any retry.")
