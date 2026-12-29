"""Install the temporary Keycloak #53313 backport only on staging, with rollback.

Run under the existing root release lock after the identity database backup.
Never changes production, proxy rules, realm membership, or authorization policy.
"""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import tempfile
import time

import backup
import owner_console as ops

BASE = "quay.io/keycloak/keycloak:26.8.4"
PATCHED = "jausi-keycloak:26.8.4-fgap53313"
PROJECT = "jausi-staging-identity"
SERVICE = "staging-keycloak"
DIRECTORY = Path("/opt/jausi-staging-identity")
SOURCE = Path(__file__).resolve().parent / "fgap-backport"


def patch_compose(raw):
    old = ("    image: " + BASE).encode()
    new = ("    image: " + PATCHED).encode()
    lines = raw.splitlines(keepends=True)
    matches = [i for i, line in enumerate(lines) if line.rstrip(b"\n") == old]
    if len(matches) != 1 or any(line.rstrip(b"\n") == new for line in lines):
        raise ValueError("Unexpected staging Keycloak image declaration")
    lines[matches[0]] = new + b"\n"
    return b"".join(lines)


def stack(*args, timeout=180):
    return ops.run("docker", "compose", "--project-directory", str(DIRECTORY),
                   "-p", PROJECT, "--env-file", str(DIRECTORY / ".env"),
                   "-f", str(DIRECTORY / "compose.yml"), *args, timeout=timeout)


def config():
    result = json.loads(stack("config", "--format", "json"))
    ops.require(result["name"] == PROJECT and set(result["services"]) == {SERVICE, "identity-db"})
    return result["services"][SERVICE]


def image_id(name):
    value = json.loads(ops.run("docker", "image", "inspect", name))[0]["Id"]
    ops.require(re.fullmatch(r"sha256:[a-f0-9]{64}", value))
    return value


def healthy(expected_image):
    issuer = "https://auth-staging.jausi.at/realms/jausi"
    for _ in range(60):
        try:
            state, env = ops.inspect(ops.KC, PROJECT, SERVICE)
            if state["Image"] != expected_image or env["KC_HOSTNAME"] != "https://auth-staging.jausi.at":
                raise ValueError("Unexpected staging Keycloak container")
            body = ops.run("docker", "exec", "jausi-netcup-caddy-1", "wget", "-q",
                           "-T", "5", "-O", "-", "--header=X-Forwarded-Proto: https",
                           "--header=X-Forwarded-Port: 443",
                           "--header=X-Forwarded-Host: auth-staging.jausi.at",
                           "http://staging-keycloak:8080/realms/jausi/.well-known/openid-configuration",
                           timeout=12)
            if json.loads(body)["issuer"] == issuer and ops.healthy():
                return
        except (ValueError, KeyError, OSError, RuntimeError, subprocess.SubprocessError):
            pass
        time.sleep(3)
    raise RuntimeError("Staging Keycloak or application health verification failed")


def atomic_write(path, data, mode):
    fd, temporary = tempfile.mkstemp(prefix=".fgap-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
            os.fchmod(stream.fileno(), mode)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


@contextmanager
def activated():
    """Roll back image/config on any unsuccessful administrative acceptance."""
    ops.require(ops.TARGET == "staging" and ops.STAGING)
    backup.require_private_directory(DIRECTORY)
    compose = DIRECTORY / "compose.yml"
    info = compose.lstat()
    ops.require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022)
    mode = stat.S_IMODE(info.st_mode)
    old = compose.read_bytes()
    before = config()
    original_image = before["image"]
    ops.require(original_image in (BASE, PATCHED))
    current = image_id(original_image)
    healthy(current)
    if original_image == PATCHED:
        # A previous completed rollout is kept; subsequent role setup remains idempotent.
        yield
        return
    candidate = patch_compose(old)
    ops.report("Building exact Keycloak 26.8.4 FGAP backport for staging only")
    ops.run("docker", "build", "--network", "none", "-t", PATCHED, str(SOURCE), timeout=600)
    patched = image_id(PATCHED)
    ops.require(patched != current)
    saved = compose.with_name("compose.yml.before-fgap-" + secrets.token_hex(6))
    atomic_write(saved, old, 0o600)
    try:
        atomic_write(compose, candidate, mode)
        after = config()
        ops.require({**before, "image": PATCHED} == after)
        stack("up", "-d", "--no-deps", "--no-build", "--pull", "never", "--force-recreate", SERVICE)
        healthy(patched)
        ops.report("Staging Keycloak backport healthy; running full permission checks")
        yield
    except BaseException:
        ops.report("Restoring prior staging Keycloak image and configuration")
        atomic_write(compose, old, mode)
        stack("up", "-d", "--no-deps", "--no-build", "--pull", "never", "--force-recreate", SERVICE)
        healthy(current)
        ops.report("Staging Keycloak rollback verified")
        raise
    else:
        ops.report("Staging Keycloak FGAP backport accepted; original image/config retained")
