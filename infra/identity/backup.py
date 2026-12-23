#!/usr/bin/env python3
"""Create and verify a private Identity database archive; never restore or delete old backups."""

import argparse
from datetime import datetime, timezone
import fcntl
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile

ENVIRONMENTS = {
    "staging": (Path("/opt/jausi-staging-identity"), "jausi-staging-identity-identity-db-1"),
    "production": (Path("/opt/jausi-production-identity"), "jausi-production-identity-identity-db-1"),
}
CONTAINERS = frozenset(container for _, container in ENVIRONMENTS.values())
DOCKER_ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}
RELEASE_LOCK = Path("/run/lock/jausi-release.lock")
MIN_FREE_BYTES = 2 * 1024**3


def require_private_directory(path: Path) -> None:
    info = path.lstat()
    if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid()
            or stat.S_IMODE(info.st_mode) != 0o700):
        raise ValueError("Expected a private owner-only directory")


def backup(identity_dir: Path, container: str, now: datetime, run=subprocess.run) -> Path:
    """Publish an archive only after a nonempty dump and successful pg_restore listing.

    CLI controls the environment/path mapping and release lock. The injected runner
    and temporary path support tests without Docker or elevated privileges.
    """
    if container not in CONTAINERS:
        raise ValueError("Unsupported Identity database container")
    if now.utcoffset() is None:
        raise ValueError("Backup time must include a timezone")
    for path, expected in ENVIRONMENTS.values():
        if identity_dir == path and container != expected:
            raise ValueError("Identity environment mismatch")
    require_private_directory(identity_dir)
    directory = identity_dir / "backups"
    directory.mkdir(mode=0o700, exist_ok=True)
    require_private_directory(directory)
    if shutil.disk_usage(directory).free < MIN_FREE_BYTES:
        raise RuntimeError("Not enough disk space for backup")
    timestamp = now.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    destination = directory / f"identity-{timestamp}.dump"
    # lstat also detects a dangling destination symlink. Never overwrite an archive.
    if os.path.lexists(destination):
        raise FileExistsError("Backup timestamp already exists")
    fd, name = tempfile.mkstemp(prefix=".partial-", dir=directory)
    partial = Path(name)
    options = dict(check=True, env=DOCKER_ENV, stderr=subprocess.DEVNULL, timeout=900)
    try:
        with os.fdopen(fd, "wb") as archive:
            run(["docker", "exec", container, "pg_dump", "-U", "keycloak", "-Fc", "identity"],
                stdin=subprocess.DEVNULL, stdout=archive, **options)
            archive.flush()
            if os.fstat(archive.fileno()).st_size == 0:
                raise RuntimeError("Identity backup is empty")
            os.fsync(archive.fileno())
        with partial.open("rb") as archive:
            run(["docker", "exec", "-i", container, "pg_restore", "-l"],
                stdin=archive, stdout=subprocess.DEVNULL, **options)
        # Atomic publication without replacing a preexisting file, even if it appeared
        # between the initial check and the successful validation.
        os.link(partial, destination, follow_symlinks=False)
        partial.unlink()
        parent_fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fsync(parent_fd)
        finally:
            os.close(parent_fd)
        return destination
    finally:
        partial.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("environment", choices=tuple(ENVIRONMENTS))
    args = parser.parse_args()
    if os.geteuid() != 0:
        print("Run this command as root", file=sys.stderr)
        return 1
    os.umask(0o077)
    identity_dir, container = ENVIRONMENTS[args.environment]
    try:
        lock_fd = os.open(RELEASE_LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        with os.fdopen(lock_fd, "r+b") as lock:
            info = os.fstat(lock.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
                raise ValueError("Untrusted release lock")
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            destination = backup(identity_dir, container, datetime.now(timezone.utc))
    except BlockingIOError:
        print("Identity backup skipped: release lock busy", file=sys.stderr)
        return 1
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError):
        # No raw Docker stderr or exception details: they may mention account data.
        print("Identity backup failed; existing archives were not deleted. Check disk, permissions and database privately.", file=sys.stderr)
        return 1
    print(f"Identity archive verified by pg_restore --list: {destination}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
