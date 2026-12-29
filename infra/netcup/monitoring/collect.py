#!/usr/bin/env python3
"""Root-owned local-only monitor. Output contains fixed service IDs, no Docker details."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from datetime import datetime, timezone

PROJECTS = {
    ("jausi-netcup", "app"): "PROD_APP",
    ("jausi-netcup", "postgres"): "PROD_DB",
    ("jausi-netcup", "caddy"): "CADDY",
    ("jausi-staging", "staging-app"): "STAGE_APP",
    ("jausi-staging", "postgres"): "STAGE_DB",
    ("jausi-production-identity", "production-keycloak"): "PROD_IDENTITY",
    ("jausi-production-identity", "identity-db"): "PROD_ID_DB",
    ("jausi-staging-identity", "staging-keycloak"): "STAGE_IDENTITY",
    ("jausi-staging-identity", "identity-db"): "STAGE_ID_DB",
}
BACKUPS = {
    "PROD_APP": Path("/opt/jausi-netcup/backups"),
    "STAGE_APP": Path("/opt/jausi-staging/backups"),
    "PROD_IDENTITY": Path("/opt/jausi-production-identity/backups"),
    "STAGE_IDENTITY": Path("/opt/jausi-staging-identity/backups"),
}


def iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat(timespec="seconds")


def cpu():
    def ticks():
        values = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
        return sum(values), values[3] + values[4]
    first, idle_first = ticks()
    time.sleep(0.25)
    second, idle_second = ticks()
    total = second - first
    return round(max(0, min(100, 100 * (1 - (idle_second - idle_first) / max(total, 1)))), 1)


def memory():
    values = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        key, value = line.split(":", 1)
        if key in {"MemTotal", "MemAvailable"}:
            values[key] = int(value.split()[0]) * 1024
    return values["MemTotal"] - values["MemAvailable"], values["MemTotal"]


def services():
    result = {key: "UNKNOWN" for key in PROJECTS.values()}
    try:
        # Docker supplies fixed Compose labels, state and health summary only.
        raw = subprocess.run(
            ["/usr/bin/docker", "ps", "-a", "--format",
             '{{.Label "com.docker.compose.project"}}\t{{.Label "com.docker.compose.service"}}\t{{.State}}\t{{.Status}}'],
            check=True, capture_output=True, text=True, timeout=8,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        return [{"id": key, "state": state} for key, state in result.items()]
    for line in raw.splitlines():
        parts = line.split("\t", 3)
        if len(parts) != 4 or (key := PROJECTS.get(tuple(parts[:2]))) is None:
            continue
        state, detail = parts[2], parts[3]
        candidate = "STOPPED" if state != "running" else (
            "UNHEALTHY" if "(unhealthy)" in detail else
            "HEALTHY" if "(healthy)" in detail else "RUNNING")
        if result[key] != "UNKNOWN":
            # Multiple matching containers: do not infer a single healthy service.
            result[key] = "UNHEALTHY"
        else:
            result[key] = candidate
    return [{"id": key, "state": state} for key, state in result.items()]


def backup_age(directory):
    # The existing backup scripts rename validated artifacts atomically.
    # This indicates a completed archive, not successful restore testing.
    try:
        candidates = [p.stat().st_mtime for p in directory.glob("*.dump") if p.is_file() and not p.is_symlink() and p.stat().st_size > 0]
        return iso(max(candidates)) if candidates else None
    except OSError:
        return None


def main():
    directory = Path("/var/lib/jausi-monitor")
    directory.mkdir(mode=0o750, exist_ok=True)
    used, total = memory()
    disk = shutil.disk_usage("/")
    output = {"checkedAt": iso(time.time()), "cpuPercent": cpu(),
              "memoryUsedBytes": used, "memoryTotalBytes": total,
              "diskUsedBytes": disk.used, "diskTotalBytes": disk.total,
              "services": services(),
              "backups": [{"id": key, "lastVerifiedAt": backup_age(path)}
                          for key, path in BACKUPS.items()]}
    fd, temp = tempfile.mkstemp(prefix=".status-", dir=directory)
    try:
        with os.fdopen(fd, "w") as file:
            json.dump(output, file)
            file.write("\n")
        os.chown(temp, 0, 10001)
        os.chmod(temp, 0o640)
        os.replace(temp, directory / "status.json")
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


if __name__ == "__main__":
    main()
