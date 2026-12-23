"""Dormant systemd templates: one independently scoped nightly backup per Identity environment."""

import configparser
import unittest
from pathlib import Path


UNITS = Path(__file__).resolve().parents[1] / "infra/identity/systemd"


def unit(name):
    parser = configparser.ConfigParser(interpolation=None)
    parser.optionxform = str
    with (UNITS / name).open() as source:
        parser.read_file(source)
    return parser


class IdentityBackupUnitsTest(unittest.TestCase):
    def test_service_is_a_private_single_shot_with_only_fixed_helper_and_instance(self):
        config = unit("jausi-identity-backup@.service")
        service = config["Service"]
        self.assertEqual(service["Type"], "oneshot")
        self.assertEqual(service["User"], "root")
        self.assertEqual(service["UMask"], "0077")
        self.assertEqual(service["ExecStart"], "/usr/local/sbin/jausi-identity-backup %i")
        self.assertFalse(any(key.startswith("Exec") and key != "ExecStart" for key in service))

    def test_timers_have_fixed_distinct_environment_instances_and_separated_schedule(self):
        for environment, time in (("production", "04:15:00"), ("staging", "04:30:00")):
            with self.subTest(environment=environment):
                config = unit(f"jausi-identity-backup-{environment}.timer")
                timer = config["Timer"]
                self.assertEqual(timer["Unit"], f"jausi-identity-backup@{environment}.service")
                self.assertEqual(timer["OnCalendar"], f"*-*-* {time} Europe/Vienna")
                self.assertEqual(timer["Persistent"], "true")
                self.assertEqual(config["Install"]["WantedBy"], "timers.target")


if __name__ == "__main__":
    unittest.main()
