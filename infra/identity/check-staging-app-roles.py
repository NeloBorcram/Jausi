#!/usr/bin/env python3
"""Read-only check of role and ID-token mapper readiness in private staging."""
import fcntl
import importlib.util
import os
from pathlib import Path
import stat
import subprocess
import sys


def load_helper(filename):
    spec = importlib.util.spec_from_file_location(filename, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def verify_roles(project, read):
    roles = load_helper("prepare-staging-app-roles.py")
    mapper = load_helper("prepare-staging-role-mapper.py")
    roles.require(project == roles.PROJECT, "Not the staging identity stack")
    realm = read()
    roles.require(isinstance(realm, dict) and realm.get("realm") == "jausi"
                  and realm.get("verifyEmail") is True, "Unexpected realm policy")
    clients = read("clients", "-q", "clientId=jausi", "-q", "max=2")
    roles.require(isinstance(clients, list) and len(clients) == 1
                  and isinstance(clients[0], dict), "Expected one Jausi client")
    client = clients[0]
    roles.require(client.get("clientId") == "jausi" and roles.valid_id(client.get("id"))
                  and client.get("protocol") == "openid-connect", "Unexpected client identity")
    expected = {"enabled": True, "publicClient": False, "standardFlowEnabled": True,
                "directAccessGrantsEnabled": False, "implicitFlowEnabled": False,
                "serviceAccountsEnabled": False}
    roles.require(all(client.get(key) is value for key, value in expected.items()),
                  "Unexpected client policy")
    client_id = client["id"]
    existing = roles.known_roles(
        read(f"clients/{client_id}/roles", "-q", "max=1000"), client_id)
    roles.require(set(existing) == set(roles.NAMES), "Missing independent app roles")
    roles.require(mapper.inspect(read, client_id), "Missing dedicated ID-token mapper")


def main():
    helper = load_helper("prepare-staging-app-roles.py")
    helper.require(os.geteuid() == 0 and sys.stdin.isatty() and sys.stderr.isatty()
                   and bool(os.environ.get("SSH_CONNECTION")),
                   "Run as root in an interactive private SSH terminal")
    os.umask(0o077)
    fd = os.open(helper.LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        helper.require(stat.S_ISREG(info.st_mode) and info.st_uid == 0
                       and info.st_mode & 0o022 == 0, "Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        staging = helper.project(helper.CONTAINER)
        helper.require(staging == helper.PROJECT and helper.project(helper.DATABASE) == staging,
                       "Not the staging identity stack")
        verify_roles(staging, helper.read)
    print("Staging client-role and ID-token mapper configuration verified; no changes made.")
    print("Signed-token, MFA, private live-role source and multi-session acceptance still required.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, subprocess.SubprocessError):
        sys.exit("Staging role readiness not verified; inspect configuration privately.")
