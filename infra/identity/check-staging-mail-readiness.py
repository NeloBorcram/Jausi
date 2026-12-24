#!/usr/bin/env python3
"""Read-only check of the configured staging realm's account lifecycle policy."""
import fcntl
import importlib.util
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

PROJECT = "jausi-staging-identity"
REALM_POLICY = {
    "realm": "jausi",
    "enabled": True,
    "sslRequired": "all",
    "registrationAllowed": True,
    "registrationEmailAsUsername": True,
    "loginWithEmailAllowed": True,
    "duplicateEmailsAllowed": False,
    "verifyEmail": True,
    "resetPasswordAllowed": True,
    "bruteForceProtected": True,
}
SMTP_POLICY = {
    "host": "smtp-relay.brevo.com",
    "port": "2525",
    "auth": "true",
    "starttls": "true",
    "ssl": "false",
}


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def matches(actual, expected):
    return isinstance(actual, dict) and all(
        type(actual.get(key)) is type(value) and actual[key] == value
        for key, value in expected.items()
    )


def configured(value):
    return (isinstance(value, str) and 0 < len(value) <= 254
            and value == value.strip() and "${" not in value
            and all(ord(char) >= 32 and ord(char) != 127 for char in value))


def verify_mail_readiness(project, read):
    require(project == PROJECT, "Not the staging identity stack")
    realm = read()
    require(matches(realm, REALM_POLICY), "Unexpected account lifecycle realm policy")
    lifetime = realm.get("actionTokenGeneratedByUserLifespan")
    require(type(lifetime) is int and 0 < lifetime <= 300,
            "Unexpected user-generated action token lifetime")
    smtp = realm.get("smtpServer")
    require(matches(smtp, SMTP_POLICY), "Unexpected SMTP policy")
    sender = smtp.get("from")
    require(configured(sender)
            and re.fullmatch(r"[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+", sender) is not None
            and configured(smtp.get("user")), "Invalid SMTP configuration")
    # Admin reads may mask or omit the password. Never infer successful SMTP auth.
    actions = read("authentication/required-actions")
    require(isinstance(actions, list) and len(actions) < 1000
            and all(isinstance(action, dict) for action in actions),
            "Malformed required actions")
    for alias in ("VERIFY_EMAIL", "UPDATE_PASSWORD"):
        entries = [action for action in actions if action.get("alias") == alias]
        require(len(entries) == 1 and entries[0].get("providerId") == alias
                and entries[0].get("enabled") is True,
                "Missing, disabled or ambiguous required action")


def main():
    spec = importlib.util.spec_from_file_location(
        "staging_roles", Path(__file__).with_name("prepare-staging-app-roles.py"))
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    require(not sys.argv[1:] and os.geteuid() == 0 and sys.stdin.isatty()
            and sys.stderr.isatty() and bool(os.environ.get("SSH_CONNECTION")),
            "Run as root in an interactive private SSH terminal")
    os.umask(0o077)
    fd = os.open(helper.LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == 0
                and info.st_mode & 0o022 == 0, "Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        staging = helper.project(helper.CONTAINER)
        require(staging == PROJECT and helper.project(helper.DATABASE) == staging,
                "Not the staging identity stack")
        verify_mail_readiness(staging, helper.read)
    print("Static staging mail and account lifecycle policy verified; no changes made.")
    print("SMTP authentication/delivery, link expiration/replay, generic reset responses")
    print("and all-session revocation still require live test-account acceptance.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, TypeError, KeyError, AttributeError,
            subprocess.SubprocessError):
        sys.exit("Staging mail readiness not verified; inspect configuration privately.")
