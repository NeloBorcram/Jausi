#!/usr/bin/python3 -I
"""Fixed, root-owned maintenance protocol; no arbitrary commands or provider credentials."""
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import urllib.request

ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}
LIB = Path("/usr/local/lib/jausi-maintenance")
ENABLED = Path("/etc/jausi/maintenance-enabled")
RELEASE_LOCK = "/run/lock/jausi-release.lock"
LEGACY_LOCK = "/opt/jausi-netcup/.deploy.lock"
ACTIONS = frozenset({"verify-vps", "restart-vps", "powercycle-vps"})
BOOT_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
DATABASES = (
    ("jausi-netcup-postgres-1", "jausi", "jausi"),
    ("jausi-staging-postgres-1", "jausi", "jausi"),
    ("jausi-production-identity-identity-db-1", "keycloak", "identity"),
    ("jausi-staging-identity-identity-db-1", "keycloak", "identity"),
)
TIMERS = ("jausi-backup.timer", "jausi-identity-backup-production.timer",
          "jausi-identity-backup-staging.timer")
APP_HOSTS = ("app.jausi.at", "app-staging.jausi.at")
IDENTITY_HOSTS = ("auth.jausi.at", "auth-staging.jausi.at")


def request(stream):
    raw = stream.read(65)
    if not raw.endswith(b"\n"):
        raise ValueError("Invalid request")
    action = raw[:-1].decode("ascii")
    if action not in ACTIONS:
        raise ValueError("Invalid action")
    return action


def activated():
    # O_NOFOLLOW prevents a symlink from acting as an activation flag.
    fd = os.open(ENABLED, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as file:
        info = os.fstat(file.fileno())
        return (stat.S_ISREG(info.st_mode) and info.st_uid == info.st_gid == 0
                and stat.S_IMODE(info.st_mode) == 0o600 and file.read(6) == b"true\n")


def run(argv):
    return subprocess.run(argv, stdin=subprocess.DEVNULL, capture_output=True, check=True,
                          text=True, cwd="/", env=ENV, timeout=900).stdout


@contextmanager
def locked():
    with ExitStack() as stack:
        # Compatible lock order with release.sh; fail fast before any backup.
        for path in (RELEASE_LOCK, LEGACY_LOCK):
            fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
            file = stack.enter_context(os.fdopen(fd, "r+b"))
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
                raise ValueError("Untrusted lock")
            fcntl.flock(file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def get_json(url):
    # No redirect following: verify the intended endpoint, not a redirected destination.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with opener.open(url, timeout=8) as response:
        if response.status != 200:
            raise ValueError("Unexpected health status")
        raw = response.read(65537)
        if len(raw) > 65536:
            raise ValueError("Unexpected health response")
        return json.loads(raw)


def verify():
    boot = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
    if not BOOT_ID.fullmatch(boot):
        raise ValueError("Invalid boot ID")
    run(["/usr/bin/systemctl", "is-active", "--quiet", "docker.service"])
    for container, user, database in DATABASES:
        run(["/usr/bin/docker", "exec", container, "pg_isready", "-U", user, "-d", database])
    for timer in TIMERS:
        run(["/usr/bin/systemctl", "is-active", "--quiet", timer])
    for host in APP_HOSTS:
        if get_json(f"https://{host}/actuator/health").get("status") != "UP":
            raise ValueError("App unhealthy")
    for host in IDENTITY_HOSTS:
        issuer = f"https://{host}/realms/jausi"
        if get_json(f"{issuer}/.well-known/openid-configuration").get("issuer") != issuer:
            raise ValueError("Identity unhealthy")
    return {"boot_id": boot, "health": "verified"}


def backup_all():
    # Existing app helper verifies pg_restore --list. Its own per-directory lock
    # serializes with the backup timer. The outer release lock is already held.
    for directory in ("/opt/jausi-netcup", "/opt/jausi-staging"):
        run(["/usr/bin/env", f"JAUSI_DIRECTORY={directory}", "/usr/local/sbin/jausi-backup"])
    # Import the installed, root-owned, reviewed Identity backup implementation.
    # Calling backup() directly avoids re-acquiring the outer release lock.
    spec = importlib.util.spec_from_file_location("maintenance_identity_backup", LIB / "backup.py")
    identity = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(identity)
    for environment in ("production", "staging"):
        directory, container = identity.ENVIRONMENTS[environment]
        identity.backup(directory, container, datetime.now(timezone.utc))


def schedule_reboot():
    # A named transient timer refuses duplicate scheduling. Reacquire the release
    # lock just before reboot; if busy, fail rather than interrupt a release.
    run(["/usr/bin/systemd-run", "--unit=jausi-maintenance-reboot", "--on-active=20s",
         "--timer-property=AccuracySec=1s", "/usr/bin/flock", "-w", "60", RELEASE_LOCK,
         "/usr/bin/flock", "-w", "60", LEGACY_LOCK, "/usr/bin/systemctl", "reboot"])


def execute(action):
    if action not in ACTIONS:
        raise ValueError("Invalid action")
    result = verify()
    if action == "verify-vps":
        return result
    backup_all()
    if action == "restart-vps":
        schedule_reboot()
    return {**result, "backups": "verified",
            "next_step": "os-reboot-scheduled" if action == "restart-vps" else "scp-powercycle"}


def main():
    if os.geteuid() != 0 or len(sys.argv) != 1:
        return 2
    os.umask(0o077)
    try:
        if not activated():
            raise ValueError("Maintenance disabled")
        signal.alarm(20)
        action = request(sys.stdin.buffer)
        signal.alarm(0)
        with locked():
            payload = execute(action)
        print(json.dumps(payload, sort_keys=True), flush=True)
    except (OSError, ValueError, UnicodeError, RuntimeError, subprocess.SubprocessError, AttributeError):
        print("Maintenance failed; inspect privately. Do not retry a disruptive command blindly.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
