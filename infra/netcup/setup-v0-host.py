#!/usr/bin/env python3
"""One-time trusted host update for the existing restricted Jausi release commands."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SBIN = Path('/usr/local/sbin')
RELEASE_LOCK = Path('/run/lock/jausi-release.lock')
LEGACY_LOCK = Path('/opt/jausi-netcup/.deploy.lock')
ENV = {'HOME': '/root', 'PATH': '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'}
HELPERS = {'release.sh': 'jausi-release', 'release-migrations.py': 'jausi-release-migrations'}
REVISION = r'[0-9a-f]{40}'
DIGEST = r'[0-9a-f]{64}'


def trusted_directory(path, owner_uid):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != owner_uid or info.st_mode & 0o022:
        raise ValueError(f'Untrusted helper directory: {path}')


def trusted_file(path, owner_uid):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != owner_uid or info.st_mode & 0o022:
        raise ValueError(f'Untrusted helper file: {path}')
    return info


def read_helper(path, owner_uid):
    info = trusted_file(path, owner_uid)
    return path.read_bytes(), stat.S_IMODE(info.st_mode)


def acquire_lock(path, owner_uid):
    fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != owner_uid or info.st_mode & 0o022:
            raise ValueError(f'Untrusted release lock: {path}')
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fd
    except BaseException:
        os.close(fd)
        raise


def atomic_write(path, data, mode):
    fd, temporary = tempfile.mkstemp(prefix='.jausi-helper-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fchmod(handle.fileno(), mode)
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def validate_sources(contents):
    # Python compile accepts CRLF but the executable Linux shebang does not.
    if any(b"\r\n" in content for content in contents.values()):
        raise ValueError("Release helpers must use LF line endings")
    subprocess.run(['/bin/bash', '--noprofile', '--norc', '-n'], input=contents['release.sh'],
                   env=ENV, capture_output=True, check=True, timeout=10)
    compile(contents['release-migrations.py'], 'release-migrations.py', 'exec')


def install_helpers(source_dir, target_dir=SBIN, release_lock=RELEASE_LOCK,
                    legacy_lock=LEGACY_LOCK, owner_uid=0):
    """Atomically replace only changed helpers under both existing release locks."""
    trusted_directory(source_dir, owner_uid)
    trusted_directory(target_dir, owner_uid)
    sources = {source: read_helper(source_dir / source, owner_uid)[0] for source in HELPERS}
    validate_sources(sources)
    lock = acquire_lock(release_lock, owner_uid)
    try:
        legacy = acquire_lock(legacy_lock, owner_uid)
        try:
            # Never overwrite the independent backup helper, keys, sudoers or app settings.
            trusted_file(target_dir / 'jausi-backup', owner_uid)
            previous = {name: read_helper(target_dir / name, owner_uid) for name in HELPERS.values()}
            updated = []
            try:
                for source, name in HELPERS.items():
                    if previous[name] == (sources[source], 0o755):
                        continue
                    atomic_write(target_dir / name, sources[source], 0o755)
                    updated.append(name)
                    if read_helper(target_dir / name, owner_uid) != (sources[source], 0o755):
                        raise ValueError('Installed release helper verification failed')
            except BaseException:
                for name in reversed(updated):
                    atomic_write(target_dir / name, *previous[name])
                raise
            return updated
        finally:
            os.close(legacy)
    finally:
        os.close(lock)


def read_status(target_dir=SBIN):
    trusted_directory(target_dir, 0)
    trusted_file(target_dir / 'jausi-release', 0)
    result = subprocess.run([str(target_dir / 'jausi-release'), 'production'], input='status\n',
                            capture_output=True, text=True, check=True, timeout=220, env=ENV)
    lines = result.stdout.splitlines()
    if len(lines) != 2 or not (production := re.fullmatch(rf'Production: ({REVISION}|legacy) ({DIGEST})', lines[0])):
        raise ValueError('Invalid production release status')
    staging = re.fullmatch(rf'Staging: ({REVISION}) ({DIGEST})', lines[1])
    if staging is None and lines[1] != 'Staging: no verified candidate':
        raise ValueError('Invalid staging release status')
    return {'production_revision': production[1], 'staging_revision': staging[1] if staging else None}


def install():
    # Ensure existing status can be read before introducing a new helper protocol.
    read_status()
    updated = install_helpers(ROOT / 'infra/netcup')
    status = read_status()
    print(json.dumps({**status, 'updated': updated}, sort_keys=True), flush=True)


def configure_roles(staging_revision, production_revision=None, *, staging_only=False):
    if production_revision is None:
        production_revision = staging_revision
    if not all(re.fullmatch(REVISION, revision) for revision in (staging_revision, production_revision)):
        raise ValueError('Supply exact reviewed application revisions')
    expected = {'production_revision': production_revision, 'staging_revision': staging_revision}
    # The trusted release status validates both installed manifests and JAR checksums.
    if read_status() != expected:
        raise ValueError('Both application environments must run their approved revision before role setup')
    # Each role installer also acquires its own release lock and independently verifies its exact JAR.
    path = ROOT / 'infra/identity/admin_write_setup.py'
    targets = [('staging', staging_revision)]
    if not staging_only:
        targets.append(('production', production_revision))
    for environment, revision in targets:
        subprocess.run(['/usr/bin/python3', '-EsB', str(path), environment, '--revision', revision],
                       cwd=path.parent, env=ENV, check=True)
        if read_status() != expected:
            raise ValueError('Application revision changed during role setup')
    print('JAUSI Staging role setup completed' if staging_only else
          'JAUSI Staging and production role setup completed', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('install', 'status', 'configure-roles'))
    parser.add_argument('--revision')
    parser.add_argument('--staging-revision')
    parser.add_argument('--production-revision')
    parser.add_argument('--staging-only', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error('Run as root from the checksum-verified reviewed archive')
    if args.staging_only and (args.action != 'configure-roles' or args.revision is not None):
        parser.error('Staging-only setup requires separate exact staging and production revisions')
    supplied = (args.revision, args.staging_revision, args.production_revision)
    if args.action == 'configure-roles':
        if args.revision is not None:
            if args.staging_revision is not None or args.production_revision is not None:
                parser.error('Use a single revision or separate environment revisions, not both')
            revisions = (args.revision, args.revision)
        else:
            revisions = (args.staging_revision, args.production_revision)
        if not all(revision is not None and re.fullmatch(REVISION, revision) for revision in revisions):
            parser.error('Supply exact reviewed application revisions')
    elif any(value is not None for value in supplied):
        parser.error('Revisions are only needed for role setup')
    os.umask(0o077)
    try:
        if args.action == 'install':
            install()
        elif args.action == 'status':
            print(json.dumps(read_status(), sort_keys=True), flush=True)
        else:
            if args.staging_only:
                configure_roles(*revisions, staging_only=True)
            else:
                configure_roles(*revisions)
    except (OSError, ValueError, SyntaxError, subprocess.SubprocessError) as error:
        # Do not publish subprocess output, environment settings, tokens or passwords.
        if isinstance(error, ValueError):
            print(f'JAUSI setup stopped: {error}', file=sys.stderr)
        elif isinstance(error, BlockingIOError):
            print('JAUSI setup stopped: another release is running; retry when it completes', file=sys.stderr)
        else:
            print(f'JAUSI setup stopped while running {args.action}; inspect the host privately', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
