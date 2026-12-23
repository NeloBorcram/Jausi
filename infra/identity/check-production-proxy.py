#!/usr/bin/env python3
"""Read-only deployment preflight; never publish the production Identity proxy."""

import argparse
import fcntl
import json
import os
from pathlib import Path
import stat
import subprocess
import sys

from production_proxy_plan import AUTH_SOURCE, AUTH_TARGET, BASE, NETWORK_NAME, OVERLAY, WITH_PROXY, update_compose_file, validate_overlay

PROJECT_DIR = Path("/opt/jausi-netcup")
PROJECT = "jausi-netcup"
ENV = PROJECT_DIR / ".env"
IDENTITY = Path("/opt/jausi-production-identity")
DOCKER_ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}
CADDY = "jausi-netcup-caddy-1"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def trusted(path, private=False, directory=False):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode), "Unexpected deployment file type")
    require(info.st_uid == 0 and not info.st_mode & 0o022, "Deployment files must be root-owned and protected")
    if private:
        require(stat.S_IMODE(info.st_mode) == (0o700 if directory else 0o600), "Private deployment file has unexpected mode")


def docker_json(arguments):
    try:
        result = subprocess.run(["docker", *arguments], cwd=PROJECT_DIR, env=DOCKER_ENV,
                                capture_output=True, check=True, timeout=30, text=True)
        return json.loads(result.stdout)
    except (subprocess.SubprocessError, OSError, ValueError):
        # Compose and Docker responses may contain credentials. Never print them.
        raise ValueError("Docker inspection or Compose rendering failed") from None


def files(enabled):
    return [str(PROJECT_DIR / path) for path in (WITH_PROXY if enabled else BASE).split(":")]


def compose_model(enabled=None):
    args = ["compose", "--project-directory", str(PROJECT_DIR), "--env-file", str(ENV), "-p", PROJECT]
    if enabled is not None:
        for path in files(enabled):
            args.extend(["-f", path])
    return docker_json([*args, "config", "--format", "json"])


def validate_live_proxy(enabled):
    container, = docker_json(["inspect", CADDY])
    require(container["State"]["Running"], "Current Caddy is not running")
    labels = container["Config"]["Labels"]
    require(labels["com.docker.compose.project"] == PROJECT and
            labels["com.docker.compose.project.working_dir"] == str(PROJECT_DIR) and
            labels["com.docker.compose.project.config_files"].split(",") == files(enabled),
            "Current Caddy Compose labels do not match the recorded configuration")
    networks = {"jausi-netcup_frontend", "jausi-staging-edge"}
    if enabled:
        networks.add(NETWORK_NAME)
    require(set(container["NetworkSettings"]["Networks"]) == networks, "Unexpected Caddy networks")
    auth_mounts = [mount for mount in container["Mounts"] if mount["Destination"] == AUTH_TARGET]
    if enabled:
        require(len(auth_mounts) == 1 and auth_mounts[0]["Source"] == AUTH_SOURCE and
                auth_mounts[0]["Type"] == "bind" and auth_mounts[0]["RW"] is False, "Unexpected production proxy mount")
    else:
        require(not auth_mounts, "Production proxy mount already exists")


def check_locked(enable):
    """Check under the caller's release lock; return the exact persisted env bytes."""
    require(os.geteuid() == 0, "Run the read-only preflight as root")
    trusted(PROJECT_DIR, directory=True)
    trusted(IDENTITY, private=True, directory=True)
    trusted(ENV, private=True)
    for path in (PROJECT_DIR / "compose.yml", PROJECT_DIR / "compose.staging-proxy.yml", PROJECT_DIR / "Caddyfile",
                 PROJECT_DIR / "staging.caddy", PROJECT_DIR / "app.env", PROJECT_DIR / "staging-proxy.env",
                 Path(OVERLAY), Path(AUTH_SOURCE)):
        trusted(path)
    # Deployed overlay and route must match this reviewed checkout exactly.
    for deployed in (Path(OVERLAY), Path(AUTH_SOURCE)):
        reviewed = Path(__file__).resolve().with_name(deployed.name)
        require(deployed.read_bytes() == reviewed.read_bytes(), "Deployed production proxy configuration differs from reviewed source")
    original = ENV.read_bytes()
    update_compose_file(original.decode("utf-8"), enable)
    baseline, candidate = compose_model(False), compose_model(True)
    validate_overlay(baseline, candidate)
    require(compose_model() == (baseline if enable else candidate), "Persisted Compose selection differs from the explicit current input files")
    validate_live_proxy(not enable)
    if enable:
        network, = docker_json(["network", "inspect", NETWORK_NAME])
        require(network["Name"] == NETWORK_NAME and network["Driver"] == "bridge", "Unexpected production identity edge")
        identity, = docker_json(["inspect", "jausi-production-identity-production-keycloak-1"])
        require(identity["State"]["Running"] and not identity["State"]["OOMKilled"] and
                NETWORK_NAME in identity["NetworkSettings"]["Networks"], "Production Identity container is not ready for proxy preflight")
    require(ENV.read_bytes() == original, "Production configuration changed during preflight")
    return original


def check(enable):
    require(os.geteuid() == 0, "Run the read-only preflight as root")
    with open("/run/lock/jausi-release.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        check_locked(enable)
    print("Proxy persistence and exact Caddy-only Compose diff verified. No changes made.")
    print("Not a cutover approval: verify registration, broker, issuer, app health, backup and rollback before any publication.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("direction", choices=("check-enable", "check-disable"))
    args = parser.parse_args()
    try:
        check(args.direction == "check-enable")
    except (ValueError, KeyError, TypeError, OSError):
        # Avoid traceback or raw Docker output containing credentials.
        print("Production proxy preflight refused; inspect ownership, lock, Compose inputs and current state privately.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
