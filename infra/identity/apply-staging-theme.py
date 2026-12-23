#!/usr/bin/env python3
"""Activate Jausi theme and optional names on the existing staging realm only."""
import argparse
import copy
import fcntl
import json
import os
from pathlib import Path
import subprocess
import tempfile

CONTAINER = "jausi-staging-identity-staging-keycloak-1"
CONFIG = "/tmp/jausi-kcadm/config"
ADMIN = ["docker", "exec", "-i", CONTAINER, "/opt/keycloak/bin/kcadm.sh"]
BACKUPS = Path("/opt/jausi-staging-identity/theme-backups")
PROFILE = "users/profile"
REALM = "realms/jausi"


def read(resource, *args):
    return json.loads(subprocess.check_output(
        ADMIN + ["get", resource, *args, "--config", CONFIG], text=True
    ))


def write(resource, data, *args):
    subprocess.run(
        ADMIN + ["update", resource, "-n", "-f", "-", *args, "--config", CONFIG],
        input=json.dumps(data), text=True, check=True,
        stdout=subprocess.DEVNULL,
    )


def current():
    realm = read(REALM)
    if realm.get("realm") != "jausi" or not realm.get("verifyEmail"):
        raise RuntimeError("Unexpected realm or disabled email verification")
    return {
        "theme": {key: realm.get(key) or "" for key in ("loginTheme", "emailTheme")},
        "profile": read(PROFILE, "-r", "jausi"),
    }


def apply(config):
    # Only the existing profile schema and two theme fields are sent, never SMTP secrets.
    # https://www.keycloak.org/docs-api/latest/rest-api/index.html
    write(PROFILE, config["profile"], "-r", "jausi")
    write(REALM, config["theme"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--restore", type=Path, help="restore a private snapshot")
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise SystemExit("Run as root")
    os.umask(0o077)
    with open("/run/lock/jausi-release.lock", "a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        project = subprocess.check_output(
            ["docker", "inspect", "-f",
             '{{index .Config.Labels "com.docker.compose.project"}}', CONTAINER],
            text=True,
        ).strip()
        if project != "jausi-staging-identity":
            raise RuntimeError("Not the staging identity stack")
        before = current()
        BACKUPS.mkdir(mode=0o700, exist_ok=True)
        if BACKUPS.is_symlink() or BACKUPS.stat().st_uid != 0 or BACKUPS.stat().st_mode & 0o077:
            raise RuntimeError("Backup directory must be private and root-owned")
        if args.restore:
            source = args.restore.resolve(strict=True)
            if source.parent != BACKUPS or source.stat().st_uid != 0 or source.stat().st_mode & 0o077:
                raise RuntimeError("Restore requires a private root-owned snapshot")
            target = json.loads(source.read_text())
        else:
            subprocess.run(
                ["docker", "exec", CONTAINER, "test", "-r",
                 "/opt/keycloak/themes/jausi/login/theme.properties"], check=True,
            )
            target = copy.deepcopy(before)
            names = {
                attr["name"]: attr for attr in target["profile"]["attributes"]
                if attr["name"] in ("firstName", "lastName")
            }
            if set(names) != {"firstName", "lastName"}:
                raise RuntimeError("Unexpected user profile schema")
            for attr in names.values():
                attr.pop("required", None)
            target["theme"] = {"loginTheme": "jausi", "emailTheme": "jausi"}
        with tempfile.NamedTemporaryFile(
            mode="w", dir=BACKUPS, prefix="before-", suffix=".json", delete=False
        ) as backup:
            json.dump(before, backup)
            backup.flush()
            os.fsync(backup.fileno())
            print(f"Recovery snapshot: {backup.name}", flush=True)
        try:
            apply(target)
            after = current()
            if after["theme"] != target["theme"]:
                raise RuntimeError("Theme verification failed")
            if not args.restore:
                if any(
                    attr.get("required") for attr in after["profile"]["attributes"]
                    if attr["name"] in ("firstName", "lastName")
                ):
                    raise RuntimeError("Name fields still required")
        except Exception:
            print("Activation failed; restoring previous profile and themes", flush=True)
            apply(before)
            raise
        print("Staging theme and profile restored" if args.restore
              else "Jausi staging theme active; first and last names optional")


if __name__ == "__main__":
    main()
