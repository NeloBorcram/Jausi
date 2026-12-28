#!/usr/bin/python3 -I
"""Install a second restricted endpoint from a reviewed checkout without enabling it."""
import argparse
import grp
import importlib.util
import os
from pathlib import Path
import pwd
import stat

ROOT = Path(__file__).resolve().parents[2]
USER = "jausi-maintenance"
HOME = Path("/var/lib/jausi-maintenance")
LIB = Path("/usr/local/lib/jausi-maintenance")
ENDPOINT = Path("/usr/local/sbin/jausi-maintenance")
FLAG = Path("/etc/jausi/maintenance-enabled")

# Reuse the existing installer’s trusted directory, atomic file and key checks.
spec = importlib.util.spec_from_file_location("operations_installer", ROOT / "infra/netcup/install-operations.py")
helpers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helpers)


def install(key):
    for path in (Path("/usr/local/sbin/jausi-backup"), Path("/usr/local/sbin/jausi-release")):
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError("Install trusted release helpers first")
    # Refuse to reuse the existing restricted staging key.
    existing = Path("/var/lib/jausi-ops/.ssh/authorized_keys")
    if existing.exists() and key.split()[1] in existing.read_text().split():
        raise ValueError("A separate maintenance key is mandatory")
    try:
        account = pwd.getpwnam(USER)
    except KeyError:
        helpers.run("/usr/sbin/useradd", "--system", "--user-group", "--no-create-home",
                    "--home-dir", str(HOME), "--shell", "/bin/bash", USER)
        account = pwd.getpwnam(USER)
    group = grp.getgrgid(account.pw_gid)
    if (account.pw_dir != str(HOME) or account.pw_shell != "/bin/bash" or group.gr_name != USER
            or set(os.getgrouplist(USER, account.pw_gid)) != {account.pw_gid}):
        raise RuntimeError("Unexpected maintenance account")
    helpers.run("/usr/sbin/usermod", "-L", USER)
    helpers.root_dir(HOME, 0o755)
    helpers.root_dir(HOME / ".ssh", 0o755)
    helpers.root_dir(LIB, 0o700)
    # Never activate or preserve activation when installing a new version.
    helpers.root_dir(FLAG.parent, 0o700)
    helpers.write(FLAG, b"false\n", 0o600)
    helpers.write(LIB / "backup.py", (ROOT / "infra/identity/backup.py").read_bytes(), 0o600)
    helpers.write(ENDPOINT, (ROOT / "infra/netcup/maintenance.py").read_bytes(), 0o755)
    rule = b'jausi-maintenance ALL=(root) NOPASSWD: /usr/local/sbin/jausi-maintenance ""\n'
    helpers.write(Path("/etc/sudoers.d/jausi-maintenance"), rule, 0o440,
                  lambda filename: helpers.run("/usr/sbin/visudo", "-cf", filename))
    authorized = f'restrict,command="sudo -n /usr/local/sbin/jausi-maintenance" {key}\n'.encode("ascii")
    helpers.write(HOME / ".ssh/authorized_keys", authorized, 0o644)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("public_key", type=Path)
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error("Run as root")
    os.umask(0o077)
    key = helpers.public_key(args.public_key)
    lock_fd = os.open("/run/lock/jausi-release.lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    import fcntl
    with os.fdopen(lock_fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError("Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        install(key)
    print("Restricted maintenance endpoint installed, disabled. No containers restarted.")


if __name__ == "__main__":
    main()
