import importlib.util
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[1] / "infra/netcup/monitoring/collect.py"
spec = importlib.util.spec_from_file_location("host_monitor", SOURCE)
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)


class CollectorTest(unittest.TestCase):
    def states(self, raw):
        with patch.object(monitor.subprocess, "run", return_value=SimpleNamespace(stdout=raw)):
            return {row["id"]: row["state"] for row in monitor.services()}

    def test_only_allowlisted_services_and_no_unverified_health_claim(self):
        actual = self.states("jausi-netcup\tapp\trunning\tUp 8 hours\n"
                             "jausi-netcup\tpostgres\trunning\tUp (healthy)\n"
                             "jausi-staging\tstaging-app\texited\tExited\n"
                             "private-project\tsecret-service\trunning\tsecret details\n")
        self.assertEqual("RUNNING", actual["PROD_APP"])
        self.assertEqual("HEALTHY", actual["PROD_DB"])
        self.assertEqual("STOPPED", actual["STAGE_APP"])
        self.assertEqual("UNKNOWN", actual["PROD_IDENTITY"])
        self.assertEqual(9, len(actual))

    def test_failure_is_unknown(self):
        with patch.object(monitor.subprocess, "run", side_effect=OSError):
            self.assertTrue(all(s["state"] == "UNKNOWN" for s in monitor.services()))

    def test_backup_age_ignores_partial_and_empty(self):
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            (folder / ".partial-1").write_bytes(b"x")
            (folder / "empty.dump").touch()
            self.assertIsNone(monitor.backup_age(folder))
            (folder / "jausi-good.dump").write_bytes(b"x")
            self.assertIsNotNone(monitor.backup_age(folder))


if __name__ == "__main__":
    unittest.main()
