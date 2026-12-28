#!/usr/bin/env python3
"""Run the restricted maintenance protocol, never accepting raw remote output."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

ACTIONS = frozenset({"verify-vps", "restart-vps", "powercycle-vps"})
BOOT_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate response key")
        result[key] = value
    return result


def validate(action, raw):
    if action not in ACTIONS or len(raw) > 4096:
        raise ValueError("Invalid response")
    data = json.loads(raw, object_pairs_hook=unique)
    keys = {"boot_id", "health"}
    if action != "verify-vps":
        keys |= {"backups", "next_step"}
    if (type(data) is not dict or set(data) != keys or type(data["boot_id"]) is not str
            or not BOOT_ID.fullmatch(data["boot_id"]) or data["health"] != "verified"):
        raise ValueError("Invalid response")
    expected = {"restart-vps": "os-reboot-scheduled", "powercycle-vps": "scp-powercycle"}
    if action != "verify-vps" and (data["backups"] != "verified" or data["next_step"] != expected[action]):
        raise ValueError("Unverified maintenance preflight")
    return data


def await_recovery(before, remote, attempts=60, pause=lambda: time.sleep(15)):
    deadline = time.monotonic() + 15 * 60
    for _ in range(attempts):
        if time.monotonic() >= deadline:
            break
        try:
            result = remote("verify-vps")
            if result["boot_id"] != before:
                return result
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        pause()
    raise RuntimeError("Recovery not verified; inspect the server in SCP")


def main():
    action = os.environ.get("OPERATION")
    host = os.environ.get("HOST", "")
    if action not in ACTIONS or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.-]*", host):
        return 1
    os.umask(0o077)
    try:
        with tempfile.TemporaryDirectory() as path:
            key, known = Path(path) / "key", Path(path) / "known_hosts"
            for target, name in ((key, "SSH_KEY"), (known, "KNOWN_HOSTS")):
                value = os.environ.pop(name)
                if not value.strip():
                    raise ValueError("Missing connection configuration")
                target.write_text(value + "\n")
                target.chmod(0o600)
            command = ["ssh", "-F", "/dev/null", "-T", "-i", str(key), "-o", "BatchMode=yes",
                       "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=yes",
                       "-o", f"UserKnownHostsFile={known}", "-o", "GlobalKnownHostsFile=/dev/null",
                       "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=20",
                       "-o", "ServerAliveCountMax=3", f"jausi-maintenance@{host}"]

            def remote(request):
                with tempfile.TemporaryFile() as output:
                    subprocess.run(command, input=(request + "\n").encode(), stdout=output,
                                   stderr=subprocess.DEVNULL, check=True,
                                   timeout=120 if request == "verify-vps" else 1800)
                    output.seek(0)
                    return validate(request, output.read(4097))

            first = remote(action)
            def report(message):
                print(message, flush=True)
                with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
                    summary.write(message + "\n")

            if action == "verify-vps":
                report("VPS health verified: both app and Identity endpoints, four databases and three backup timers.")
                return 0
            report("All four database backups verified; initial health verified.")
            if action == "powercycle-vps":
                report("READY: owner may now use SCP Powercycle (graceful ACPI shutdown/start). "
                       "Do not use Reset or Power Off. Only act while this workflow is running.")
            else:
                report("Graceful OS reboot scheduled; waiting for a changed boot ID and healthy services.")
            await_recovery(first["boot_id"], remote)
            report("New boot ID and VPS health verified. " + (
                "Owner must confirm in SCP that the server fully powered off/on and KVM Update notice cleared."
                if action == "powercycle-vps" else "OS reboot is not proof of a hypervisor update."))
            return 0
    except (OSError, ValueError, RuntimeError, KeyError, subprocess.SubprocessError):
        print("Maintenance not verified. Inspect SCP privately; never blindly repeat a disruptive request.",
              file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
