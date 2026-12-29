"""Maintenance contract tests: fake commands and no real server access."""
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import Mock, patch

import yaml

ROOT = Path(__file__).resolve().parents[1]
BOOT = "11111111-2222-4333-8444-555555555555"


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "infra/netcup" / f"{name}.py")
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


class MaintenanceContract(unittest.TestCase):
    def setUp(self):
        self.host = module("maintenance")
        self.runner = module("maintenance-runner")

    def test_exact_host_requests(self):
        for command in ("verify-vps", "restart-vps", "powercycle-vps"):
            self.assertEqual(self.host.request(io.BytesIO((command + "\n").encode())), command)
        for command in (b"reboot\n", b"status\n", b"restart-vps; id\n", b"powercycle-vps\nextra", b"verify-vps"):
            with self.assertRaises((ValueError, UnicodeError)):
                self.host.request(io.BytesIO(command))

    def test_backup_failure_never_schedules_reboot(self):
        with patch.object(self.host, "verify", return_value={"boot_id": BOOT, "health": "verified"}), \
             patch.object(self.host, "backup_all", side_effect=RuntimeError("failed")), \
             patch.object(self.host, "schedule_reboot") as restart:
            with self.assertRaises(RuntimeError):
                self.host.execute("restart-vps")
            restart.assert_not_called()

    def test_powercycle_does_not_shutdown_guest(self):
        with patch.object(self.host, "verify", return_value={"boot_id": BOOT, "health": "verified"}), \
             patch.object(self.host, "backup_all") as backups, \
             patch.object(self.host, "schedule_reboot") as restart:
            result = self.host.execute("powercycle-vps")
            backups.assert_called_once()
            restart.assert_not_called()
            self.assertEqual(result, {"boot_id": BOOT, "health": "verified", "backups": "verified",
                                      "next_step": "scp-powercycle"})

    def test_restart_requires_backups_and_acknowledges_scheduling(self):
        order = []
        with patch.object(self.host, "verify", side_effect=lambda: order.append("verify") or
                          {"boot_id": BOOT, "health": "verified"}), \
             patch.object(self.host, "backup_all", side_effect=lambda: order.append("backup")), \
             patch.object(self.host, "schedule_reboot", side_effect=lambda: order.append("restart")):
            result = self.host.execute("restart-vps")
        self.assertEqual(order, ["verify", "backup", "restart"])
        self.assertEqual(result["next_step"], "os-reboot-scheduled")

    def test_verify_is_read_only(self):
        with patch.object(self.host, "verify", return_value={"boot_id": BOOT, "health": "verified"}), \
             patch.object(self.host, "backup_all") as backups, \
             patch.object(self.host, "schedule_reboot") as restart:
            self.assertEqual(self.host.execute("verify-vps"), {"boot_id": BOOT, "health": "verified"})
            backups.assert_not_called()
            restart.assert_not_called()

    def test_runner_rejects_raw_data_and_unverified_backup(self):
        good = {"boot_id": BOOT, "health": "verified", "backups": "verified", "next_step": "scp-powercycle"}
        self.assertEqual(self.runner.validate("powercycle-vps", json.dumps(good).encode()), good)
        for bad in ({**good, "raw": "secret"}, {**good, "backups": "failed"},
                    {**good, "boot_id": "not-a-uuid"}, {**good, "next_step": "os-reboot-scheduled"}):
            with self.assertRaises(ValueError):
                self.runner.validate("powercycle-vps", json.dumps(bad).encode())

    def test_recovery_needs_changed_boot_id(self):
        remote = Mock(side_effect=[{"boot_id": BOOT, "health": "verified"},
                                   {"boot_id": BOOT, "health": "verified"},
                                   {"boot_id": "abcdefab-2222-4333-8444-555555555555", "health": "verified"}])
        result = self.runner.await_recovery(BOOT, remote, attempts=3, pause=lambda: None)
        self.assertNotEqual(result["boot_id"], BOOT)
        with self.assertRaises(RuntimeError):
            self.runner.await_recovery(BOOT, lambda _: {"boot_id": BOOT, "health": "verified"},
                                       attempts=2, pause=lambda: None)

    def test_unhealthy_baseline_never_backs_up_or_reboots(self):
        with patch.object(self.host, "verify", side_effect=ValueError("not healthy")), \
             patch.object(self.host, "backup_all") as backups, \
             patch.object(self.host, "schedule_reboot") as restart:
            with self.assertRaises(ValueError):
                self.host.execute("restart-vps")
            backups.assert_not_called()
            restart.assert_not_called()

    def test_recovery_retries_only_read_only_verification(self):
        remote = Mock(side_effect=[subprocess.TimeoutExpired("ssh", 5),
                                   {"boot_id": "abcdefab-2222-4333-8444-555555555555", "health": "verified"}])
        self.runner.await_recovery(BOOT, remote, attempts=2, pause=lambda: None)
        self.assertEqual([call.args for call in remote.call_args_list], [("verify-vps",), ("verify-vps",)])

    def test_workflow_gates_fail_closed(self):
        wf = yaml.load((ROOT / ".github/workflows/vps-maintenance.yml").read_text(), Loader=yaml.BaseLoader)
        auth = wf["jobs"]["authorize"]["steps"][0]["run"]
        gate = wf["jobs"]["maintenance"]["steps"][0]["run"]
        base = {"PATH": os.defpath, "GITHUB_REF": "refs/heads/main", "ACTOR": "owner",
                "TRIGGERING_ACTOR": "owner", "OWNER": "owner", "OPERATION": "restart-vps", "DOWNTIME": "true", "ATTEMPT": "1"}

        def run(script, env):
            return subprocess.run(["bash", "--noprofile", "--norc", "-c", script],
                                  env=env, capture_output=True, timeout=5).returncode

        self.assertEqual(run(auth, base), 0)
        for override in ({"ACTOR": "collaborator"}, {"TRIGGERING_ACTOR": "collaborator"},
                         {"GITHUB_REF": "refs/heads/topic"}, {"DOWNTIME": "false"}, {"ATTEMPT": "2"},
                         {"OPERATION": "restart-vps; id"}, {"OWNER": ""}):
            self.assertNotEqual(run(auth, {**base, **override}), 0)
        self.assertEqual(run(auth, {**base, "OPERATION": "verify-vps", "DOWNTIME": "false"}), 0)
        for env in ({}, {"ENABLED": "true"}, {"MAINTENANCE": "true"},
                    {"ENABLED": "false", "MAINTENANCE": "true"},
                    {"ENABLED": "true", "MAINTENANCE": "false"}):
            self.assertNotEqual(run(gate, env), 0)
        self.assertEqual(run(gate, {"ENABLED": "true", "MAINTENANCE": "true"}), 0)

    def test_workflow_is_separate_disabled_and_serialized(self):
        wf = yaml.load((ROOT / ".github/workflows/vps-maintenance.yml").read_text(), Loader=yaml.BaseLoader)
        self.assertEqual(wf["on"]["workflow_dispatch"]["inputs"]["operation"]["options"],
                         ["verify-vps", "restart-vps", "powercycle-vps"])
        self.assertEqual(wf["concurrency"]["group"], "jausi-netcup-release")
        self.assertEqual(wf["permissions"], {})
        self.assertEqual(wf["jobs"]["maintenance"]["environment"], "netcup-maintenance")
        steps = wf["jobs"]["maintenance"]["steps"]
        self.assertIn("NETCUP_OPERATIONS_ENABLED", str(steps[0]))
        self.assertIn("NETCUP_MAINTENANCE_ENABLED", str(steps[0]))
        self.assertIn("TRIGGERING_ACTOR", str(wf["jobs"]["authorize"]))
        self.assertNotIn("NETCUP_OPERATIONS_SSH_KEY", str(wf))


if __name__ == "__main__":
    unittest.main()
