#!/usr/bin/python3 -I
"""Install the fixed operations endpoint after reviewing its exact source revision."""
import argparse
import base64
import fcntl
import grp
import os
from pathlib import Path
import pwd
import re
import stat
import subprocess
import tempfile

USER = "jausi-ops"
HOME = Path("/var/lib/jausi-ops")
LIB = Path("/usr/local/lib/jausi-operations")
ROOT = Path(__file__).resolve().parents[2]
ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}


def run(*args):
    subprocess.run(args, check=True, env=ENV, stdin=subprocess.DEVNULL)


def root_dir(path, mode):
    if not path.exists():
        path.mkdir(mode=mode)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_gid != 0 or info.st_mode & 0o022:
        raise RuntimeError(f"Untrusted directory: {path}")
    path.chmod(mode)


def write(path, data, mode, validator=None):
    if os.path.lexists(path):
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError(f"Untrusted file: {path}")
    fd, temporary = tempfile.mkstemp(dir=path.parent, prefix=".operations-")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
            os.fchmod(handle.fileno(), mode)
        if validator:
            validator(temporary)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def public_key(path):
    text = path.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/=]+(?: [^\r\n]+)?", text):
        raise ValueError("Supply exactly one Ed25519 public key")
    key = text.split()[1]
    decoded = base64.b64decode(key, validate=True)
    if len(decoded) != 51 or decoded[:19] != b"\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20":
        raise ValueError("Invalid Ed25519 key encoding")
    return "ssh-ed25519 " + key


def install(key):
    for path in (Path("/usr/local/sbin/jausi-release"), Path("/usr/local/sbin/jausi-backup")):
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError(f"Install trusted release helpers first: {path}")
    try:
        account = pwd.getpwnam(USER)
    except KeyError:
        run("/usr/sbin/useradd", "--system", "--user-group", "--no-create-home", "--home-dir", str(HOME),
            "--shell", "/bin/bash", USER)
        account = pwd.getpwnam(USER)
    group = grp.getgrgid(account.pw_gid)
    if (account.pw_dir != str(HOME) or account.pw_shell != "/bin/bash" or group.gr_name != USER
            or set(os.getgrouplist(USER, account.pw_gid)) != {account.pw_gid}):
        raise RuntimeError("Unexpected existing operations account; inspect privately")
    run("/usr/sbin/usermod", "-L", USER)
    root_dir(HOME, 0o755)
    root_dir(HOME / ".ssh", 0o755)
    root_dir(LIB, 0o700)
    # Install only reviewed files from this local checkout. Never fetch code as root remotely.
    for source, target in ((ROOT / "infra/identity/backup.py", LIB / "backup.py"),
                           (ROOT / "scripts/staging_auth_diagnostics.py", LIB / "staging_auth_diagnostics.py")):
        write(target, source.read_bytes(), 0o600)
    write(Path("/usr/local/sbin/jausi-ops"), (ROOT / "infra/netcup/operations.py").read_bytes(), 0o755)
    rule = b'jausi-ops ALL=(root) NOPASSWD: /usr/local/sbin/jausi-ops ""\n'
    write(Path("/etc/sudoers.d/jausi-ops"), rule, 0o440,
          lambda filename: run("/usr/sbin/visudo", "-cf", filename))
    authorized = f'restrict,command="sudo -n /usr/local/sbin/jausi-ops" {key}\n'.encode("ascii")
    write(HOME / ".ssh/authorized_keys", authorized, 0o644)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("public_key", type=Path)
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error("Run as root")
    os.umask(0o077)
    key = public_key(args.public_key)
    fd = os.open("/run/lock/jausi-release.lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError("Untrusted release lock")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        install(key)
    print("Restricted operations endpoint installed. No containers or application settings changed.")


if __name__ == "__main__":
    main()
