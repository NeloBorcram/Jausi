#!/usr/bin/env python3
"""Explicit, reversible proxy publication only. No app, realm or broker changes."""

import argparse
from contextlib import contextmanager
import fcntl
import importlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import time

from production_proxy_transition import transition, validate_publication_gate, validate_legacy

# Keep the existing hyphenated read-only CLI path compatible.
preflight = importlib.import_module("check-production-proxy")
IDENTITY = preflight.IDENTITY
PROJECT_DIR = preflight.PROJECT_DIR
ENV = preflight.ENV
CADDY = preflight.CADDY
COMMAND_ENV = preflight.DOCKER_ENV
REALM = "/admin/realms/jausi"
KEYCLOAK = "jausi-production-identity-production-keycloak-1"
ISSUER = "https://auth.jausi.at/realms/jausi"
DISCOVERY = "/realms/jausi/.well-known/openid-configuration"
OTHER_CONTAINERS = (
    "jausi-netcup-app-1", "jausi-netcup-postgres-1", "jausi-staging-staging-app-1",
    "jausi-staging-postgres-1", KEYCLOAK, "jausi-production-identity-identity-db-1",
    "jausi-staging-identity-staging-keycloak-1", "jausi-staging-identity-identity-db-1",
)


def run(args, *, read=False, timeout=30, environment=COMMAND_ENV):
    try:
        completed = subprocess.run(args, cwd=PROJECT_DIR, env=environment, timeout=timeout,
                                   stdout=subprocess.PIPE if read else subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, check=True)
        return completed.stdout if read else None
    except (OSError, subprocess.SubprocessError):
        raise RuntimeError("A production proxy check or operation failed") from None


@contextmanager
def lock(path):
    fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as handle:
        info = os.fstat(handle.fileno())
        preflight.require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
                          "Untrusted deployment lock")
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def write_private(contents, path):
    with open(path, "wb") as target:
        target.write(contents)
        target.flush()
        os.fsync(target.fileno())


def fsync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def persist(contents):
    fd, path = tempfile.mkstemp(prefix=".proxy-transition.", dir=PROJECT_DIR)
    os.close(fd)
    try:
        write_private(contents, path)
        os.replace(path, ENV)
        fsync_directory(PROJECT_DIR)
    finally:
        Path(path).unlink(missing_ok=True)


def snapshot(contents):
    fd, path = tempfile.mkstemp(prefix="proxy-before-", dir=IDENTITY)
    os.close(fd)
    write_private(contents, path)
    fsync_directory(IDENTITY)
    print("Private recovery copy:", path, flush=True)


def compose(*args):
    return ["docker", "compose", "--project-directory", str(PROJECT_DIR),
            "--env-file", str(ENV), "-p", preflight.PROJECT, *args]


def inspect(name):
    container, = preflight.docker_json(["inspect", name])
    preflight.require(container["State"]["Running"], "Required container not running")
    return container


def container_ids():
    return {name: inspect(name)["Id"] for name in OTHER_CONTAINERS}


def legacy_environment():
    app_environment = preflight.compose_model()["services"]["app"]["environment"]
    live_environment = dict(value.split("=", 1) for value in
                            inspect("jausi-netcup-app-1")["Config"]["Env"])
    validate_legacy(app_environment)
    validate_legacy(live_environment)
    return app_environment


def kcadm(path):
    # Uses the previously authenticated, temporary private Admin CLI context.
    # https://www.keycloak.org/docs-api/latest/rest-api/
    return json.loads(run(["docker", "exec", "-i", KEYCLOAK, "/opt/keycloak/bin/kcadm.sh",
                           "get", "http://127.0.0.1:8080" + path,
                           "--config", "/tmp/jausi-kcadm/config"], read=True))


def require_publication_gate():
    environment = legacy_environment()
    realm = kcadm(REALM)
    provider_list = kcadm(REALM + "/identity-provider/instances")
    preflight.require(isinstance(provider_list, list) and len(provider_list) == 1
                      and provider_list[0].get("alias") == "google", "Unexpected identity providers")
    providers = [kcadm(REALM + "/identity-provider/instances/google")]
    clients = kcadm(REALM + "/clients?clientId=jausi")
    client, = [client for client in clients if client.get("clientId") == "jausi"]
    validate_publication_gate(realm, providers, client, environment)


def require_reviewed_routes():
    source = Path(__file__).resolve().parent
    preflight.require((PROJECT_DIR / "Caddyfile").read_bytes() == (source / "../netcup/Caddyfile").read_bytes(),
                      "Production Caddyfile differs from reviewed source")
    staging = (source / "../netcup/staging.caddy").read_bytes() + (source / "auth-staging.caddy").read_bytes()
    preflight.require((PROJECT_DIR / "staging.caddy").read_bytes() == staging,
                      "Staging route differs from reviewed source")


def validate_caddy(image, enabled):
    # Same currently running Caddy image, isolated validation container, no host ports,
    # no production data/config volumes. Suppress logs (the rendered model includes secrets).
    # https://caddyserver.com/docs/command-line#caddy-validate
    model = preflight.compose_model(enabled)
    image_tag = model["services"]["caddy"]["image"]
    local_image, = preflight.docker_json(["image", "inspect", image_tag])
    preflight.require(local_image["Id"] == image, "Local Caddy image tag has changed")
    environment = {key: model["services"]["caddy"]["environment"][key]
                   for key in ("STAGING_HTTP_USER", "STAGING_HTTP_PASSWORD_HASH")}
    args = ["docker", "run", "--rm", "--pull=never", "--network=none",
            "-e", "STAGING_HTTP_USER", "-e", "STAGING_HTTP_PASSWORD_HASH",
            "-v", f"{PROJECT_DIR}/Caddyfile:/etc/caddy/Caddyfile:ro",
            "-v", f"{PROJECT_DIR}/staging.caddy:/etc/caddy/staging/staging.caddy:ro"]
    if enabled:
        args += ["-v", f"{preflight.AUTH_SOURCE}:{preflight.AUTH_TARGET}:ro"]
    run([*args, image, "caddy", "validate", "--config", "/etc/caddy/Caddyfile",
         "--adapter", "caddyfile"], timeout=45, environment={**COMMAND_ENV, **environment})


def curl(host, path, *, status=False):
    # Use local Caddy but require valid HTTPS and hostname. External DNS/TLS
    # must additionally be checked from outside VPS during acceptance.
    args = ["curl", "--silent", "--show-error", "--noproxy", "*", "--connect-timeout", "5",
            "--max-time", "10", "--resolve", f"{host}:443:127.0.0.1"]
    if status:
        args += ["--output", "/dev/null", "--write-out", "%{http_code}"]
    else:
        args += ["--fail"]
    return run([*args, f"https://{host}{path}"], read=True, timeout=15)


def health(host):
    preflight.require(json.loads(curl(host, "/actuator/health")).get("status") == "UP",
                      "Application health not UP")


def verify_routes(enabled):
    # No redirect following, no -k, no credentials. Check both app routes.
    health("app.jausi.at")
    health("app-staging.jausi.at")
    preflight.require(curl("app-staging.jausi.at", "/login", status=True) == b"401",
                      "Staging app access protection missing")
    preflight.require(curl("auth-staging.jausi.at", "/realms/jausi/protocol/openid-connect/auth",
                           status=True) == b"401", "Staging Identity access protection missing")
    if enabled:
        doc = json.loads(curl("auth.jausi.at", DISCOVERY))
        preflight.require(doc.get("issuer") == ISSUER, "Production issuer mismatch")
        for path in ("/admin/", "/realms/master/.well-known/openid-configuration"):
            preflight.require(curl("auth.jausi.at", path, status=True) == b"404",
                              "Restricted Identity route exposed")
    else:
        # Without the auth host, TLS handshake commonly fails (no matching cert).
        # A successful connection must not proxy OIDC to the Identity instance.
        # The exact no-overlay Compose model, no network/mount, and audited
        # Caddy config are checked separately; TLS/404 alone is not authoritative.
        try:
            code = curl("auth.jausi.at", DISCOVERY, status=True)
        except RuntimeError:
            pass
        else:
            preflight.require(code == b"404", "Production Identity route still exposed")


def verify(enabled, before, image):
    preflight.check_locked(not enabled)
    require_reviewed_routes()
    require_publication_gate()
    preflight.require(container_ids() == before and inspect(CADDY)["Image"] == image,
                      "Unexpected container replacement or Caddy image change")
    # ACME may need time to provision auth.jausi.at on first publication.
    for attempt in range(24):
        try:
            verify_routes(enabled)
            return
        except (ValueError, KeyError, TypeError, RuntimeError):
            if attempt == 23:
                raise RuntimeError("Post-transition HTTPS and health checks failed") from None
            time.sleep(5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("direction", choices=("enable", "disable"))
    parser.add_argument("--approved-proxy-window", action="store_true", required=True,
                        help="Confirm separately approved proxy-only maintenance; not an app/Google cutover")
    args = parser.parse_args()
    preflight.require(os.geteuid() == 0 and sys.stdin.isatty(),
                      "Root and interactive approval required")
    os.umask(0o077)
    enable = args.direction == "enable"
    confirmation = "PUBLISH-PROXY-ONLY" if enable else "REMOVE-PROXY-ONLY"
    preflight.require(input(f"Type {confirmation} to proceed: ") == confirmation,
                      "Confirmation missing")
    with lock(Path("/run/lock/jausi-release.lock")), lock(PROJECT_DIR / ".deploy.lock"):
        original = preflight.check_locked(enable)
        require_reviewed_routes()
        # Both directions refuse nonlegacy application configuration. Disabling a
        # published IdP after users migrate is not an application rollback.
        require_publication_gate()
        before = container_ids()
        image = inspect(CADDY)["Image"]
        verify_routes(not enable)
        validate_caddy(image, enable)
        preflight.require(ENV.read_bytes() == original, "Environment changed during check")
        # A second live realm check under the same lock closes the normal
        # provisioning race. Admin changes outside the lock are prohibited.
        require_publication_gate()
        snapshot(original)
        transition(original, enable, persist=persist,
                   recreate=lambda: run(compose("up", "-d", "--no-deps", "--force-recreate",
                                                "--no-build", "--pull", "never", "caddy"), timeout=90),
                   verify=lambda state: verify(state, before, image))
    print("Production proxy transition verified; application, database and Google remain unchanged.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        sys.exit(str(error))
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        sys.exit("Production proxy refused; inspect prerequisites privately. No app or Google cutover.")
