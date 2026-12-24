#!/usr/bin/env python3
"""Apply the reviewed broker routes without recreating containers or publishing production."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile

SOURCE = Path(__file__).resolve().parent
STAGING = Path('/opt/jausi-netcup/staging.caddy')
PRODUCTION = Path('/opt/jausi-production-identity/auth-production.caddy')
CADDY = 'jausi-netcup-caddy-1'
STAGING_TARGET = '/etc/caddy/staging/staging.caddy'
PRODUCTION_TARGET = '/etc/caddy/staging/auth-production.caddy'
BROKER_SUFFIX = b' /realms/jausi/broker/after-first-broker-login /realms/jausi/broker/after-post-broker-login'


def previous_proxy(candidate):
    if candidate.count(BROKER_SUFFIX) != 1:
        raise ValueError('Expected exactly one reviewed broker route addition')
    return candidate.replace(BROKER_SUFFIX, b'', 1)


def needs_update(current, candidate):
    previous = previous_proxy(candidate)
    if current == candidate:
        return False
    if current != previous:
        raise ValueError('Unexpected proxy contents; refusing to overwrite local changes')
    return True


def command(*args):
    return subprocess.check_output(args, timeout=30, stderr=subprocess.DEVNULL)


def exec_caddy(*args):
    return command('docker', 'exec', CADDY, *args)


def health():
    for service in ('app', 'staging-app'):
        payload = exec_caddy('wget', '-qO-', '-T', '5', f'http://{service}:8080/actuator/health')
        if json.loads(payload).get('status') != 'UP':
            raise RuntimeError('Application health check failed')


def public_status(path):
    return command('curl', '--noproxy', '*', '-sS', '--max-time', '10', '-o', '/dev/null',
                   '-w', '%{http_code}', 'https://auth-staging.jausi.at' + path).decode()


def check_routes():
    for path in ('/realms/jausi/broker/after-first-broker-login',
                 '/realms/jausi/broker/after-post-broker-login'):
        if public_status(path) != '401':
            raise RuntimeError('Staging broker route is missing or not protected')
    for path in ('/admin/', '/realms/master/.well-known/openid-configuration',
                 '/realms/jausi/broker/google/token'):
        if public_status(path) != '404':
            raise RuntimeError('Unexpected public identity route')


def safe_read(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise ValueError('Expected an existing root-owned proxy file')
    return path.read_bytes()


def backup(path, data):
    with tempfile.NamedTemporaryFile(prefix=path.name + '.before-broker-',
                                     dir=path.parent, delete=False) as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    print('Private proxy backup:', handle.name, flush=True)


def validate_reload():
    for action in ('validate', 'reload'):
        exec_caddy('caddy', action, '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile')


def update(environment):
    details = json.loads(command('docker', 'inspect', CADDY))[0]
    if (details['Config']['Labels']['com.docker.compose.project'] != 'jausi-netcup'
            or details['State']['Running'] is not True):
        raise ValueError('Unexpected Caddy container')
    mounts = {m['Destination']: m['Source'] for m in details['Mounts']}
    if environment == 'production-prepared':
        if PRODUCTION_TARGET in mounts or str(PRODUCTION) in mounts.values():
            raise ValueError('Production proxy is mounted; a separate approved transition is required')
        candidate = (SOURCE / 'auth-production.caddy').read_bytes()
        current = safe_read(PRODUCTION)
        if needs_update(current, candidate):
            backup(PRODUCTION, current)
            # Not mounted: atomically replace the prepared file, preserving its mode.
            with tempfile.NamedTemporaryFile(dir=PRODUCTION.parent, delete=False) as handle:
                temporary = Path(handle.name)
                try:
                    os.fchmod(handle.fileno(), stat.S_IMODE(PRODUCTION.stat().st_mode))
                    handle.write(candidate)
                    handle.flush()
                    os.fsync(handle.fileno())
                    os.replace(temporary, PRODUCTION)
                finally:
                    temporary.unlink(missing_ok=True)
        print('Production proxy preparation updated; no publication or reload performed')
        return
    if mounts.get(STAGING_TARGET) != str(STAGING):
        raise ValueError('Unexpected staging Caddy bind mount')
    candidate = (SOURCE.parent / 'netcup/staging.caddy').read_bytes() + (SOURCE / 'auth-staging.caddy').read_bytes()
    current = safe_read(STAGING)
    changed = needs_update(current, candidate)
    if exec_caddy('cat', STAGING_TARGET) != current:
        raise ValueError('Container and host proxy files differ')
    health()
    if changed:
        backup(STAGING, current)
    try:
        if changed:
            # Keep the existing inode: Caddy has a file bind mount.
            STAGING.write_bytes(candidate)
            validate_reload()
        health()
        check_routes()
    except (Exception, KeyboardInterrupt):
        if changed:
            STAGING.write_bytes(current)
            validate_reload()
            health()
            print('Staging proxy rolled back', flush=True)
        raise
    print('Staging broker routes verified; protected routes 401, private routes 404; apps healthy')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('environment', choices=('staging', 'production-prepared'))
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error('Run as root after review')
    os.umask(0o077)
    with open('/run/lock/jausi-release.lock', 'a') as release, open('/opt/jausi-netcup/.deploy.lock', 'a') as deploy:
        for lock in (release, deploy):
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        update(args.environment)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, KeyError) as exc:
        raise SystemExit('Proxy update stopped: ' + type(exc).__name__ + '; inspect VPS state before retrying') from None
